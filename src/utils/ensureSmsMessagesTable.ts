/**
 * Runtime creation, for DynamoDB Local only, of what the SMS sweep remembers
 * (src/utils/smsSweep.ts, smsLinks.ts). In AWS it belongs to the
 * NextService-DynamoDB stack, with a TTL on `expiresAt`, and this only finds
 * it there.
 *
 * - SmsMessages: `sms#<key>`, one per SMS decided, so that none is sent twice;
 *   `link#<hash>`, one per link an SMS carried, by the hash of its code.
 */
import {
  DynamoDBClient,
  CreateTableCommand,
  DescribeTableCommand,
  ResourceInUseException,
  ResourceNotFoundException,
  type CreateTableCommandInput
} from '@aws-sdk/client-dynamodb'
import { fromIni } from '@aws-sdk/credential-provider-ini'
import path from 'path'
import { TABLES } from '@/lib/tables'
import { retryAfterFreeze } from '@/utils/awsFreezeRetry'

const isLocal =
  process.env.NODE_ENV === 'development' && !!process.env.DYNAMODB_ENDPOINT

let rawClient: DynamoDBClient | null = null
function getRawClient(): DynamoDBClient {
  if (rawClient) return rawClient

  if (isLocal) {
    rawClient = new DynamoDBClient({
      region: 'localhost',
      endpoint: process.env.DYNAMODB_ENDPOINT,
      credentials: { accessKeyId: 'dummy', secretAccessKey: 'dummy' }
    })
    return rawClient
  }

  const config: ConstructorParameters<typeof DynamoDBClient>[0] = {
    region: process.env.REGION || 'eu-central-1'
  }

  if (process.env.ACCESS_KEY_ID && process.env.SECRET_ACCESS_KEY) {
    config.credentials = {
      accessKeyId: process.env.ACCESS_KEY_ID,
      secretAccessKey: process.env.SECRET_ACCESS_KEY
    }
  } else if (!['production', 'staging'].includes(process.env.NODE_ENV || '')) {
    try {
      config.credentials = fromIni({
        filepath: path.join(process.cwd(), '.aws', 'credentials'),
        configFilepath: path.join(process.cwd(), '.aws', 'config'),
        profile: 'default'
      })
    } catch { /* fall through */ }
  }

  rawClient = retryAfterFreeze(new DynamoDBClient(config))
  return rawClient
}

const smsSpec: CreateTableCommandInput = {
  TableName: TABLES.SmsMessages,
  AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
  KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }]
}

function applyBilling(s: CreateTableCommandInput): CreateTableCommandInput {
  if (isLocal) {
    return { ...s, ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 } }
  }
  return { ...s, BillingMode: 'PAY_PER_REQUEST' }
}

async function waitForActive(client: DynamoDBClient, name: string): Promise<void> {
  for (let i = 0; i < 30; i++) {
    try {
      const desc = await client.send(new DescribeTableCommand({ TableName: name }))
      if (desc.Table?.TableStatus === 'ACTIVE') return
    } catch { /* keep polling */ }
    await new Promise((r) => setTimeout(r, 1000))
  }
}

async function ensureTable(spec: CreateTableCommandInput): Promise<void> {
  const client = getRawClient()
  const name = spec.TableName!

  try {
    const desc = await client.send(new DescribeTableCommand({ TableName: name }))
    if (desc.Table?.TableStatus === 'ACTIVE') return
    await waitForActive(client, name)
    return
  } catch (err) {
    if (!(err instanceof ResourceNotFoundException)) return
  }

  try {
    await client.send(new CreateTableCommand(applyBilling(spec)))
    await waitForActive(client, name)
  } catch (err) {
    if (err instanceof ResourceInUseException) {
      await waitForActive(client, name)
      return
    }
    console.error(`[ensureSmsMessagesTable] ${name} failed:`, err)
  }
}

let ready: Promise<void> | null = null

export function ensureSmsMessagesTable(): Promise<void> {
  if (!ready) ready = ensureTable(smsSpec)
  return ready
}
