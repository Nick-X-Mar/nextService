import { NextRequest, NextResponse } from 'next/server'
import { QueryCommand } from '@aws-sdk/lib-dynamodb'
import { getAdminFromRequest } from '@/utils/adminAuth'
import { batchGetById } from '@/utils/batchGetById'
import { dynamoDB } from '@/utils/dynamoService'
import { ensureEventLogsTable } from '@/utils/ensureEventTables'
import { collectAll } from '@/utils/pagination'
import { smsCredit } from '@/utils/smsCredit'
import { deliveryReportUrl } from '@/utils/smsDeliveryReports'
import { withMetrics } from '@/utils/withMetrics'
import { CREDIT_EUR } from '@/lib/sms-credit'
import { TABLES } from '@/lib/tables'
import { EventName, type EventLogRecord, type EventNameValue } from '@/types/events'
import type { AdminSmsReport, AdminSmsRow, SmsDelivery, SmsStatus } from '@/types/sms'

const DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * The SMS of a date range, newest first, with what BulkGate reported on each
 * and what is left in the wallet. The number is read from the client's or the
 * garage's row now: EventLogs never holds it.
 */
async function _GET(request: NextRequest) {
  try {
    const admin = await getAdminFromRequest(request)
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    await ensureEventLogsTable()

    const query = request.nextUrl.searchParams
    const day = (name: string, fallback: Date) => {
      const raw = query.get(name)
      return raw && DAY.test(raw) ? raw : fallback.toISOString().slice(0, 10)
    }
    const from = `${day('from', new Date(Date.now() - 30 * 86_400_000))}T00:00:00.000Z`
    const to = `${day('to', new Date())}T23:59:59.999Z`

    const [credit, sends, reports, lastReport] = await Promise.all([
      smsCredit(),
      eventsBetween(EventName.SmsSent, from, to),
      // A report comes after its SMS, possibly after the range ends.
      eventsBetween(EventName.SmsDeliveryReported, from, '9999'),
      dynamoDB.send(new QueryCommand({
        TableName: TABLES.EventLogs,
        IndexName: 'EventNameIndex',
        KeyConditionExpression: 'eventName = :e',
        ExpressionAttributeValues: { ':e': EventName.SmsDeliveryReported },
        ScanIndexForward: false,
        Limit: 1,
      })),
    ])

    const [clients, garages] = await Promise.all([
      batchGetById(TABLES.Clients, sends.map((s) => s.clientId), {
        projection: 'id, firstName, lastName, email, phoneNumber',
      }),
      batchGetById(TABLES.Garages, sends.map((s) => s.garageId), { projection: 'id, companyName, mobile' }),
    ])
    const delivery = deliveryBySms(reports)

    const items = sends.map((event): AdminSmsRow => {
      const meta = event.metadata ?? {}
      const outcome = String(meta.outcome ?? '')
      const reported = typeof meta.smsId === 'string' ? delivery.get(meta.smsId) : undefined
      const client = event.clientId ? clients.get(event.clientId) : undefined
      const garage = event.garageId ? garages.get(event.garageId) : undefined
      const status: SmsStatus = outcome === 'sent' ? reported?.status ?? 'sent' : outcome === 'failed' ? 'failed' : 'skipped'
      return {
        id: event.eventId,
        at: event.timestamp,
        kind: String(meta.kind ?? ''),
        status,
        reason: String(meta.errorType ?? meta.reason ?? '') || null,
        requestId: event.requestId ?? null,
        to: event.clientId ? {
          type: 'client',
          id: event.clientId,
          name: [client?.firstName, client?.lastName].filter(Boolean).join(' ') || String(client?.email ?? '') || 'Guest',
          phone: String(client?.phoneNumber ?? ''),
        } : event.garageId ? {
          type: 'garage',
          id: event.garageId,
          name: String(garage?.companyName ?? event.garageId),
          phone: String(garage?.mobile ?? ''),
        } : null,
        credits: outcome === 'sent' ? reported?.price ?? (typeof meta.parts === 'number' ? meta.parts : null) : null,
      }
    }).sort((a, b) => b.at.localeCompare(a.at))

    const count = (...statuses: SmsStatus[]) => items.filter((i) => statuses.includes(i.status)).length
    const credits = items.reduce((sum, i) => sum + (i.credits ?? 0), 0)
    const body: AdminSmsReport = {
      credit,
      items,
      totals: {
        sent: count('sent', 'queued', 'delivered', 'undelivered'),
        delivered: count('delivered'),
        notDelivered: count('undelivered', 'failed'),
        skipped: count('skipped'),
        credits: Math.round(credits * 100) / 100,
        eur: Math.round(credits * CREDIT_EUR * 100) / 100,
      },
      deliveryReports: {
        url: deliveryReportUrl(),
        lastAt: (lastReport.Items?.[0]?.timestamp as string | undefined) ?? null,
      },
    }
    return NextResponse.json(body)
  } catch (error) {
    console.error('Admin SMS report error:', error)
    return NextResponse.json({ error: 'Failed to load the SMS report' }, { status: 500 })
  }
}

function eventsBetween(eventName: EventNameValue, from: string, to: string): Promise<EventLogRecord[]> {
  return collectAll<EventLogRecord>(
    async (startKey) => {
      const res = await dynamoDB.send(new QueryCommand({
        TableName: TABLES.EventLogs,
        IndexName: 'EventNameIndex',
        KeyConditionExpression: 'eventName = :e AND #ts BETWEEN :from AND :to',
        ExpressionAttributeNames: { '#ts': 'timestamp' },
        ExpressionAttributeValues: { ':e': eventName, ':from': from, ':to': to },
        ExclusiveStartKey: startKey,
      }))
      return { Items: res.Items as EventLogRecord[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
    },
    `${eventName} events`
  )
}

/**
 * One verdict per SMS from its reports: the latest for each part counts (a
 * `queued` is followed by a final one), it arrived when every part did, and
 * it cost what its parts cost.
 */
function deliveryBySms(reports: EventLogRecord[]): Map<string, { status: SmsDelivery; price: number | null }> {
  const parts = new Map<string, Map<string, { status: SmsDelivery; price?: number }>>()
  for (const report of [...reports].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    const meta = report.metadata as { smsId?: string; partId?: string; status?: SmsDelivery; price?: number } | undefined
    if (!meta?.smsId || !meta.partId || !meta.status) continue
    const bySms = parts.get(meta.smsId) ?? new Map()
    bySms.set(meta.partId, { status: meta.status, price: meta.price ?? bySms.get(meta.partId)?.price })
    parts.set(meta.smsId, bySms)
  }
  return new Map([...parts].map(([smsId, byPart]) => {
    const all = [...byPart.values()]
    const status: SmsDelivery = all.some((p) => p.status === 'undelivered') ? 'undelivered'
      : all.every((p) => p.status === 'delivered') ? 'delivered' : 'queued'
    const prices = all.flatMap((p) => (p.price === undefined ? [] : [p.price]))
    return [smsId, { status, price: prices.length ? prices.reduce((a, b) => a + b, 0) : null }]
  }))
}

export const GET = withMetrics(_GET)
