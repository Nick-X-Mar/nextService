import { QueryCommand } from '@aws-sdk/lib-dynamodb'
import { batchGetById } from '@/utils/batchGetById'
import { dynamoDB } from '@/utils/dynamoService'
import { collectAll } from '@/utils/pagination'
import { getCategoryText } from '@/utils/categoryLabels'
import { TABLES } from '@/lib/tables'
import type { ActivityNames } from '@/lib/activity'
import { EventName, type EventLogRecord, type EventNameValue } from '@/types/events'

/** Every row of one event in [from, to), by its index. */
export function eventsBetween(eventName: EventNameValue, from: string, to: string): Promise<EventLogRecord[]> {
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

/** Every event of every kind in [from, to): one query per kind, side by side. */
export async function allEventsBetween(from: string, to: string): Promise<EventLogRecord[]> {
  const kinds = [...new Set(Object.values(EventName))]
  return (await Promise.all(kinds.map((name) => eventsBetween(name, from, to)))).flat()
}

/** Everything on one request's timeline, plus the delivery reports of its SMS. */
export async function eventsOfRequest(requestId: string): Promise<EventLogRecord[]> {
  const own = await collectAll<EventLogRecord>(
    async (startKey) => {
      const res = await dynamoDB.send(new QueryCommand({
        TableName: TABLES.EventLogs,
        IndexName: 'RequestTimelineIndex',
        KeyConditionExpression: 'requestId = :r',
        ExpressionAttributeValues: { ':r': requestId },
        ExclusiveStartKey: startKey,
      }))
      return { Items: res.Items as EventLogRecord[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
    },
    `events of ${requestId}`
  )
  const sms = own.filter((e) => e.eventName === EventName.SmsSent && typeof e.metadata?.smsId === 'string')
  if (sms.length === 0) return own
  const ids = new Set(sms.map((e) => e.metadata!.smsId as string))
  const since = sms.map((e) => e.timestamp).sort()[0]
  const reports = await eventsBetween(EventName.SmsDeliveryReported, since, '9999')
  return [...own, ...reports.filter((e) => ids.has(e.metadata?.smsId as string))]
}

/** The names of the clients, garages and requests the events mention. */
export async function activityNames(events: EventLogRecord[]): Promise<ActivityNames> {
  const requestIds = new Set<string>()
  const pageRequest = /\/requests\/[^/]+\/details\/(sr-[0-9a-f-]{36})\//
  for (const e of events) {
    if (e.requestId) requestIds.add(e.requestId)
    const onPage = typeof e.metadata?.path === 'string' ? pageRequest.exec(e.metadata.path)?.[1] : undefined
    if (onPage) requestIds.add(onPage)
  }
  const requests = await batchGetById(TABLES.ServiceRequests, [...requestIds], {
    projection: 'id, clientId, vehicleId, category',
  })
  const vehicles = await batchGetById(TABLES.Vehicles, [...requests.values()].map((r) => r.vehicleId as string), {
    projection: 'id, brand, #model',
    names: { '#model': 'model' },
  })
  const clientIds = [
    ...events.flatMap((e) => [e.clientId, e.actorType === 'client' ? e.actorId : undefined]),
    ...[...requests.values()].map((r) => r.clientId as string),
  ]
  const garageIds = events.flatMap((e) => [e.garageId, e.actorType === 'garage' ? e.actorId : undefined])
  const [clients, garages] = await Promise.all([
    batchGetById(TABLES.Clients, clientIds, { projection: 'id, firstName, lastName' }),
    batchGetById(TABLES.Garages, garageIds, { projection: 'id, companyName' }),
  ])

  const clientName = (c: Record<string, unknown>) =>
    [c.firstName, c.lastName].filter((v) => typeof v === 'string' && v.trim()).join(' ') || 'Guest'
  return {
    clients: new Map([...clients].map(([id, c]) => [id, { name: clientName(c) }])),
    garages: new Map([...garages].map(([id, g]) => [id, { name: (g.companyName as string) || 'Garage' }])),
    requests: new Map([...requests].map(([id, r]) => {
      const v = vehicles.get(r.vehicleId as string)
      const car = [v?.brand, v?.model].filter(Boolean).join(' ')
      return [id, {
        title: [car, getCategoryText((r.category as string) || '')].filter(Boolean).join(' · ') || id,
        clientId: r.clientId as string | undefined,
      }]
    })),
  }
}
