/**
 * Runs the real SMS sweep (src/utils/smsSweep.ts) over a small world of its
 * own and prints what it did, as JSON, for sms.spec.ts to check.
 *
 * On its own tables (TABLE_PREFIX, set by the spec) and in its own process:
 * the suite's shared local database holds hundreds of garages and open
 * requests, and a sweep of that would decide on thousands of SMS. Local only;
 * a local server texts nobody, so each SMS ends as `skipped`, reason `local`.
 */
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient, ListTablesCommand } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { TABLES } from '@/lib/tables'
import { sweepSms } from '@/utils/smsSweep'

const raw = new DynamoDBClient({
  region: 'localhost',
  endpoint: process.env.DYNAMODB_ENDPOINT,
  credentials: { accessKeyId: 'dummy', secretAccessKey: 'dummy' },
})
const db = DynamoDBDocumentClient.from(raw)

const now = new Date()
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

async function createTable(name: string, index?: [name: string, hash: string, range: string]) {
  const throughput = { ReadCapacityUnits: 5, WriteCapacityUnits: 5 }
  const keys = [...new Set(['id', ...(index ? index.slice(1) : [])])]
  await raw.send(new CreateTableCommand({
    TableName: name,
    AttributeDefinitions: keys.map((AttributeName) => ({ AttributeName, AttributeType: 'S' as const })),
    KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
    ProvisionedThroughput: throughput,
    ...(index ? {
      GlobalSecondaryIndexes: [{
        IndexName: index[0],
        KeySchema: [{ AttributeName: index[1], KeyType: 'HASH' as const }, { AttributeName: index[2], KeyType: 'RANGE' as const }],
        Projection: { ProjectionType: 'ALL' as const },
        ProvisionedThroughput: throughput,
      }],
    } : {}),
  }))
}

const put = (TableName: string, Item: Record<string, unknown>) => db.send(new PutCommand({ TableName, Item }))
const offer = (garageId: string, createdAt: string) =>
  put(TABLES.Offers, { id: `offer-${garageId}`, serviceRequestId: 'sr-clutch', garageId, createdAt, status: 'pending', offerAmount: 100 })
const setRequest = (id: string, field: string, value: unknown) => db.send(new UpdateCommand({
  TableName: TABLES.ServiceRequests, Key: { id }, UpdateExpression: 'SET #f = :v',
  ExpressionAttributeNames: { '#f': field }, ExpressionAttributeValues: { ':v': value },
}))

/** Every SMS decided so far, as `kind request recipient`. */
async function decided(): Promise<string[]> {
  const { Items = [] } = await db.send(new ScanCommand({ TableName: TABLES.SmsMessages }))
  return Items.filter((i) => String(i.id).startsWith('sms#')).map((i) => `${i.kind} ${i.requestId} ${i.userId}`).sort()
}

async function main() {
  if (!process.env.TABLE_PREFIX || !process.env.DYNAMODB_ENDPOINT) throw new Error('Run by sms.spec.ts only')
  await Promise.all([
    createTable(TABLES.Clients),
    createTable(TABLES.Garages),
    createTable(TABLES.ServiceRequests, ['StatusIndex', 'status', 'createdAt']),
    createTable(TABLES.Offers, ['ServiceRequestOffersIndex', 'serviceRequestId', 'createdAt']),
    createTable(TABLES.ChatMessages, ['RequestMessagesIndex', 'requestId', 'timestamp']),
  ])
  await Promise.all([
    put(TABLES.Clients, { id: 'client-1', phoneNumber: '+306900000001' }),
    put(TABLES.Garages, { id: 'mechanic-1', isActive: true, businessTypes: ['mechanic'], mobile: '6900000002' }),
    put(TABLES.Garages, { id: 'mechanic-2', isActive: true, businessTypes: ['mechanic'], mobile: '2100000000' }),
    put(TABLES.Garages, { id: 'painter', isActive: true, businessTypes: ['bodywork'], mobile: '6900000003' }),
    put(TABLES.Garages, { id: 'pending', isActive: false, businessTypes: ['mechanic'], mobile: '6900000004' }),
    put(TABLES.ServiceRequests, { id: 'sr-clutch', clientId: 'client-1', category: 'symplektis', status: 'pending', createdAt: ago(90) }),
    put(TABLES.ServiceRequests, { id: 'sr-booked', clientId: 'client-1', category: 'symplektis', status: 'appointment', createdAt: ago(90) }),
  ])

  const steps: Record<string, unknown> = {}
  const step = async (name: string, at = now) => { steps[name] = { ...(await sweepSms(at)), all: await decided() } }

  await step('filed')
  await step('again')
  await offer('mechanic-1', ago(5))
  // Two runs at once, as when the Lambda is started twice.
  const both = await Promise.all([sweepSms(now), sweepSms(now)])
  steps.offered = { sent: both[0].skipped + both[1].skipped, all: await decided() }
  await offer('mechanic-2', ago(4))
  await step('second offer, first unopened')
  await setRequest('sr-clutch', 'clientOffersSeenAt', ago(3))
  await offer('mechanic-3', ago(2))
  await step('third offer, others opened, within the hour')
  await step('third offer, an hour later', later(61))
  await put(TABLES.ChatMessages, { id: 'm1', requestId: 'sr-clutch', garageId: 'mechanic-1', senderType: 'client', senderId: 'client-1', timestamp: ago(20) })
  await step('client asked', later(61))

  const { Items: links = [] } = await db.send(new ScanCommand({ TableName: TABLES.SmsMessages }))
  const { Items: events = [] } = await db.send(new ScanCommand({ TableName: TABLES.EventLogs }))
  console.log(`RESULT${JSON.stringify({
    steps,
    links: links.filter((l) => String(l.id).startsWith('link#')).map((l) => ({ path: l.path, signsIn: !!l.signsInUntil })),
    events: events.map((e) => ({ kind: e.metadata.kind, to: e.clientId ?? e.garageId, outcome: e.metadata.outcome, reason: e.metadata.reason })),
  })}`)
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1 })
  .finally(async () => {
    const { TableNames = [] } = await raw.send(new ListTablesCommand({ ExclusiveStartTableName: undefined }))
    const mine = TableNames.filter((name) => process.env.TABLE_PREFIX && name.startsWith(process.env.TABLE_PREFIX))
    await Promise.all(mine.map((TableName) => raw.send(new DeleteTableCommand({ TableName }))))
  })
