/**
 * Give every stored mobile its country's code: `6912345678` becomes
 * `+306912345678`, as every form and API now store it (src/utils/phone.ts).
 * Clients.phoneNumber and Garages.mobile. A number that is no mobile, a
 * landline above all, is left as it is and counted: it gets no SMS.
 *
 * Dry run by default; pass --apply to write. Each write is conditional on the
 * number still being the one read. Numbers are printed by their last three
 * digits only.
 *
 * Usage (local DynamoDB):
 *   DYNAMODB_ENDPOINT=http://localhost:8000 npx tsx scripts/normalize-phones.ts [--apply]
 *
 * Usage (AWS, credentials from the project-local .aws/ folder; staging by
 * default, REGION=eu-south-1 for production):
 *   npx tsx scripts/normalize-phones.ts [--apply]
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, ScanCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { fromIni } from '@aws-sdk/credential-provider-ini'
import path from 'path'
import { TABLES } from '../src/lib/tables'
import { normalizeMobile } from '../src/utils/phone'

const REGION = process.env.REGION || 'eu-central-1'
const ENDPOINT = process.env.DYNAMODB_ENDPOINT
const APPLY = process.argv.includes('--apply')
const isLocal = !!ENDPOINT && ENDPOINT.includes('localhost')

// Same credential resolution as scripts/backfill-metric-ttl.ts.
const db = DynamoDBDocumentClient.from(new DynamoDBClient(isLocal
  ? { region: 'localhost', endpoint: ENDPOINT, credentials: { accessKeyId: 'dummy', secretAccessKey: 'dummy' } }
  : {
      region: REGION,
      credentials:
        process.env.ACCESS_KEY_ID && process.env.SECRET_ACCESS_KEY
          ? { accessKeyId: process.env.ACCESS_KEY_ID, secretAccessKey: process.env.SECRET_ACCESS_KEY }
          : fromIni({
              filepath: path.join(process.cwd(), '.aws', 'credentials'),
              configFilepath: path.join(process.cwd(), '.aws', 'config'),
              profile: 'default',
            }),
    }))

async function normalize(table: string, field: string) {
  let startKey: Record<string, unknown> | undefined
  const count = { already: 0, changed: 0, notMobile: 0 }
  do {
    const page = await db.send(new ScanCommand({
      TableName: table,
      ProjectionExpression: 'id, #f',
      ExpressionAttributeNames: { '#f': field },
      ExclusiveStartKey: startKey,
    }))
    for (const row of page.Items ?? []) {
      const stored = row[field]
      if (typeof stored !== 'string' || !stored.trim()) continue
      const mobile = normalizeMobile(stored)
      if (!mobile) { count.notMobile++; console.log(`  ${row.id}: …${stored.slice(-3)} is no mobile, left as it is`); continue }
      if (mobile === stored) { count.already++; continue }
      count.changed++
      if (!APPLY) continue
      await db.send(new UpdateCommand({
        TableName: table,
        Key: { id: row.id },
        UpdateExpression: 'SET #f = :mobile',
        ConditionExpression: '#f = :stored',
        ExpressionAttributeNames: { '#f': field },
        ExpressionAttributeValues: { ':mobile': mobile, ':stored': stored },
      }))
    }
    startKey = page.LastEvaluatedKey
  } while (startKey)
  console.log(`${table}.${field}: ${count.changed} ${APPLY ? 'changed' : 'to change'}, ${count.already} already right, ${count.notMobile} no mobile`)
}

async function main() {
  console.log(`${isLocal ? 'local' : REGION}${APPLY ? '' : ' (dry run, pass --apply to write)'}`)
  await normalize(TABLES.Clients, 'phoneNumber')
  await normalize(TABLES.Garages, 'mobile')
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err)
  process.exitCode = 1
})
