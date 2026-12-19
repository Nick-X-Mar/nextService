import { DeleteCommand, PutCommand, QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { batchGetById } from '@/utils/batchGetById'
import { dynamoDB } from '@/utils/dynamoService'
import { ensureEventLogsTable } from '@/utils/ensureEventTables'
import { ensureRequestDeclinesTable } from '@/utils/ensureLedgerTables'
import { ensureSmsMessagesTable } from '@/utils/ensureSmsMessagesTable'
import { log } from '@/utils/logger'
import { collectAll } from '@/utils/pagination'
import { messageThread, type WaitingMessage } from '@/utils/requestWaiting'
import { createSmsLink, type SmsLinkTarget } from '@/utils/smsLinks'
import { sendSms } from '@/utils/smsService'
import { athensDateTime, athensToday } from '@/utils/athensTime'
import { CLIENT_SMS_ORDER, mayTextClient, planSms, type PlanGarage, type PlanMessage, type PlanOffer, type PlanRequest, type PlannedSms } from '@/lib/sms-plan'
import { smsLink, smsText } from '@/lib/sms-texts'
import { TABLES } from '@/lib/tables'
import { EventName, type EventLogRecord } from '@/types/events'
import { ServiceRequestStatus } from '@/types/statuses'

/**
 * Sends the SMS that are due: reads the pending requests, asks planSms()
 * (src/lib/sms-plan.ts, the rules) what each calls for, and sends what it has
 * not sent before. The only thing in the app that sends SMS; the
 * `sms-sweeper` Lambda calls it every few minutes through
 * /api/internal/sms-sweep/. So nobody who files a request or an offer waits
 * for BulkGate, and what happens within minutes is one SMS.
 */

/** A request older than this is over, whatever its status still says. */
const REQUEST_WINDOW_MS = 45 * 86_400_000
/** Amplify cuts a request at 30 seconds; what is left goes in the next run. */
const TIME_BUDGET_MS = 20_000
const AT_ONCE = 5
const KEPT_FOR_SECONDS = 60 * 86_400

export interface SweepResult { due: number; sent: number; skipped: number; failed: number; held: number }

export async function sweepSms(now = new Date()): Promise<SweepResult> {
  const started = Date.now()
  const result: SweepResult = { due: 0, sent: 0, skipped: 0, failed: 0, held: 0 }
  await Promise.all([ensureSmsMessagesTable(), ensureEventLogsTable(), ensureRequestDeclinesTable()])

  const plan = await planAll(now)
  const fresh = await notSentBefore(plan)
  result.due = fresh.length
  if (fresh.length === 0) return result

  const [clients, garages, textedToday] = await Promise.all([
    batchGetById(TABLES.Clients, idsOf(fresh, 'client'), { projection: 'id, phoneNumber' }),
    batchGetById(TABLES.Garages, idsOf(fresh, 'garage'), { projection: 'id, mobile' }),
    clientsTextedToday(now),
  ])

  // One SMS a client a run, the one that matters most; the rest is asked again next time.
  const chosen: PlannedSms[] = fresh.filter((sms) => sms.to.type === 'garage')
  const toClients = fresh.filter((sms) => sms.to.type === 'client')
    .sort((a, b) => CLIENT_SMS_ORDER.indexOf(a.kind) - CLIENT_SMS_ORDER.indexOf(b.kind))
  const taken = new Set<string>()
  for (const sms of toClients) {
    if (taken.has(sms.to.id) || !mayTextClient(textedToday.get(sms.to.id) ?? [], now)) { result.held++; continue }
    taken.add(sms.to.id)
    chosen.push(sms)
  }

  for (let i = 0; i < chosen.length; i += AT_ONCE) {
    if (Date.now() - started > TIME_BUDGET_MS) { result.held += chosen.length - i; break }
    const outcomes = await Promise.all(chosen.slice(i, i + AT_ONCE).map((sms) => {
      const row = (sms.to.type === 'client' ? clients : garages).get(sms.to.id)
      return send(sms, (sms.to.type === 'client' ? row?.phoneNumber : row?.mobile) as string | undefined, now)
    }))
    for (const outcome of outcomes) if (outcome) result[outcome]++
  }
  return result
}

async function planAll(now: Date): Promise<PlannedSms[]> {
  const since = new Date(now.getTime() - REQUEST_WINDOW_MS).toISOString()
  const requests = (await collectAll<PlanRequest>(async (startKey) => {
    const res = await dynamoDB.send(new QueryCommand({
      TableName: TABLES.ServiceRequests,
      IndexName: 'StatusIndex',
      KeyConditionExpression: '#s = :pending',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':pending': ServiceRequestStatus.PENDING },
      ProjectionExpression: 'id, clientId, category, #s, createdAt, clientOffersSeenAt, clientReadAt',
      ExclusiveStartKey: startKey,
    }))
    return { Items: res.Items as PlanRequest[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
  }, 'sms sweep: pending requests')).filter((r) => r.createdAt >= since)
  if (requests.length === 0) return []

  const garages = (await collectAll<PlanGarage & { isActive?: boolean }>(async (startKey) => {
    const res = await dynamoDB.send(new ScanCommand({
      TableName: TABLES.Garages,
      ProjectionExpression: 'id, businessTypes, isActive',
      FilterExpression: 'isActive = :true',
      ExpressionAttributeValues: { ':true': true },
      ExclusiveStartKey: startKey,
    }))
    return { Items: res.Items as PlanGarage[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
  }, 'sms sweep: active garages'))

  const plan: PlannedSms[] = []
  for (let i = 0; i < requests.length; i += 20) {
    plan.push(...(await Promise.all(requests.slice(i, i + 20).map(async (request) => {
      const [offers, messages, declines] = await Promise.all([
        byRequest<PlanOffer>(TABLES.Offers, 'ServiceRequestOffersIndex', 'serviceRequestId', request.id),
        byRequest<WaitingMessage>(TABLES.ChatMessages, 'RequestMessagesIndex', 'requestId', request.id),
        byRequest<{ garageId: string }>(TABLES.RequestDeclines, 'RequestDeclinesIndex', 'requestId', request.id),
      ])
      return planSms({
        request,
        offers,
        messages: messages.flatMap((m): PlanMessage[] => {
          const garageId = messageThread(m)
          return garageId ? [{ garageId, senderType: String(m.senderType), timestamp: String(m.timestamp) }] : []
        }),
        garages,
        declinedBy: new Set(declines.map((d) => d.garageId)),
        now,
      })
    }))).flat())
  }
  return plan
}

function byRequest<T>(table: string, index: string, key: string, requestId: string): Promise<T[]> {
  return collectAll<T>(async (startKey) => {
    const res = await dynamoDB.send(new QueryCommand({
      TableName: table,
      IndexName: index,
      KeyConditionExpression: '#k = :r',
      ExpressionAttributeNames: { '#k': key },
      ExpressionAttributeValues: { ':r': requestId },
      ExclusiveStartKey: startKey,
    }))
    return { Items: res.Items as T[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
  }, `sms sweep: ${table} of ${requestId}`)
}

const claimId = (sms: PlannedSms) => `sms#${sms.key}`
const idsOf = (plan: PlannedSms[], type: 'client' | 'garage') => plan.filter((s) => s.to.type === type).map((s) => s.to.id)

async function notSentBefore(plan: PlannedSms[]): Promise<PlannedSms[]> {
  const known = await batchGetById(TABLES.SmsMessages, plan.map(claimId), { projection: 'id' })
  return plan.filter((sms) => !known.has(claimId(sms)))
}

/** When each client was texted today (Athens): what went out, or would have on a stage that texts nobody. */
async function clientsTextedToday(now: Date): Promise<Map<string, string[]>> {
  const midnight = athensDateTime(athensToday(now), '00:00') ?? new Date(now.getTime() - 86_400_000)
  const rows = await collectAll<EventLogRecord>(async (startKey) => {
    const res = await dynamoDB.send(new QueryCommand({
      TableName: TABLES.EventLogs,
      IndexName: 'EventNameIndex',
      KeyConditionExpression: 'eventName = :e AND #ts >= :since',
      ExpressionAttributeNames: { '#ts': 'timestamp' },
      ExpressionAttributeValues: { ':e': EventName.SmsSent, ':since': midnight.toISOString() },
      ExclusiveStartKey: startKey,
    }))
    return { Items: res.Items as EventLogRecord[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
  }, 'sms sweep: sent today')
  const times = new Map<string, string[]>()
  for (const row of rows) {
    const { outcome, reason } = (row.metadata ?? {}) as { outcome?: string; reason?: string }
    if (!row.clientId || !(outcome === 'sent' || reason === 'local' || reason === 'staging')) continue
    times.set(row.clientId, [...(times.get(row.clientId) ?? []), row.timestamp])
  }
  return times
}

/**
 * Takes the SMS with a conditional write, so that of two runs at once one
 * sends it, then sends it. Given back when BulkGate could not be reached, for
 * the next run to try; the idempotency key keeps that from sending two.
 */
async function send(sms: PlannedSms, phone: string | undefined, now: Date): Promise<'sent' | 'skipped' | 'failed' | null> {
  const id = claimId(sms)
  try {
    await dynamoDB.send(new PutCommand({
      TableName: TABLES.SmsMessages,
      Item: {
        id,
        kind: sms.kind,
        requestId: sms.requestId,
        userType: sms.to.type,
        userId: sms.to.id,
        createdAt: now.toISOString(),
        expiresAt: Math.floor(now.getTime() / 1000) + KEPT_FOR_SECONDS,
      },
      ConditionExpression: 'attribute_not_exists(id)',
    }))
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return null
    log.error('Could not take an SMS to send', { kind: sms.kind, requestId: sms.requestId, error })
    return 'failed'
  }
  try {
    const token = await createSmsLink(linkTarget(sms))
    const { outcome, retry } = await sendSms({
      to: phone,
      text: smsText(sms.kind, smsLink(token), sms.offerCount),
      kind: sms.kind,
      idempotencyKey: sms.key.slice(0, 255),
      requestId: sms.requestId,
      ...(sms.to.type === 'client' ? { clientId: sms.to.id } : { garageId: sms.to.id }),
    })
    if (retry) await dynamoDB.send(new DeleteCommand({ TableName: TABLES.SmsMessages, Key: { id } }))
    return outcome
  } catch (error) {
    log.error('An SMS could not be sent', { kind: sms.kind, requestId: sms.requestId, error })
    return 'failed'
  }
}

/** Where its link leads: the conversation for a message, the request for everything else. */
function linkTarget(sms: PlannedSms): SmsLinkTarget {
  const { type: userType, id: userId } = sms.to
  const { requestId, garageId } = sms
  const chat = sms.kind === 'chat_client' || sms.kind === 'chat_garage'
  const path = userType === 'client'
    ? chat ? `/requests/${userId}/chats/${requestId}/?garageId=${garageId}` : `/requests/${userId}/details/${requestId}/`
    : chat ? `/garage-dashboard/${userId}/chat/${requestId}/` : `/garage-dashboard/${userId}/offers/${requestId}/`
  return { userType, userId, requestId, path }
}
