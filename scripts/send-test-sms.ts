/**
 * Send one test SMS through BulkGate to the stage's `testRecipient`, with the
 * credentials in that region's `nextservice/bulkgate` secret: checks the
 * credentials, the "NextService" sender and Greek text end to end. Prints the
 * outcome, never the secret; the number only by its last three digits.
 *
 * Dry run by default (reads the secret, sends nothing); pass --send to send.
 * Costs about 0.07€ of BulkGate credit per run.
 *
 * Usage (credentials from the project-local .aws/ folder; staging by default,
 * REGION=eu-south-1 for production):
 *   npx tsx scripts/send-test-sms.ts [--send]
 */

import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { fromIni } from '@aws-sdk/credential-provider-ini'
import { randomUUID } from 'crypto'
import path from 'path'
import {
  BULKGATE_SECRET_NAME,
  SMS_SENDER,
  parseBulkGateSecret,
  sendBulkGateSms,
  toBulkGateNumber,
} from '../src/lib/bulkgate'

const REGION = process.env.REGION || 'eu-central-1'
const SEND = process.argv.includes('--send')

// Same credential resolution as scripts/backfill-metric-ttl.ts.
const client = new SecretsManagerClient({
  region: REGION,
  credentials:
    process.env.ACCESS_KEY_ID && process.env.SECRET_ACCESS_KEY
      ? { accessKeyId: process.env.ACCESS_KEY_ID, secretAccessKey: process.env.SECRET_ACCESS_KEY }
      : fromIni({
          filepath: path.join(process.cwd(), '.aws', 'credentials'),
          configFilepath: path.join(process.cwd(), '.aws', 'config'),
          profile: 'default',
        }),
})

async function main() {
  const res = await client.send(new GetSecretValueCommand({ SecretId: BULKGATE_SECRET_NAME }))
  const secret = parseBulkGateSecret(res.SecretString)
  if (!secret) {
    console.log(`${REGION}: ${BULKGATE_SECRET_NAME} is not filled in yet (it still holds CDK's placeholder).`)
    process.exitCode = 1
    return
  }
  const number = toBulkGateNumber(secret.testRecipient ?? '')
  if (!number) {
    console.log(`${REGION}: the secret has no usable testRecipient (+30…).`)
    process.exitCode = 1
    return
  }
  const masked = `…${number.slice(-3)}`
  console.log(`${REGION}: application ${secret.applicationId}, test recipient ${masked}, sender ${SMS_SENDER}`)
  if (!SEND) {
    console.log('Dry run: nothing sent. Pass --send to send one SMS.')
    return
  }

  const text = `NextService: Δοκιμαστικό SMS (${REGION}). Αν το διαβάζεις, τα SMS δουλεύουν! https://www.nextservice.gr/`
  const result = await sendBulkGateSms(secret, {
    number,
    text,
    idempotencyKey: `test-${randomUUID()}`,
    tag: 'test',
  })
  if (result.ok) {
    const cost = result.price !== undefined ? `, price ${result.price}` : ''
    const left = result.credit !== undefined ? `, credit left ${result.credit}` : ''
    console.log(`Sent to ${masked}: sms_id ${result.smsId}${cost}${left}`)
  } else {
    console.log(`Not sent: ${result.type}${result.code ? ` (${result.code})` : ''}: ${result.message}`)
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err)
  process.exitCode = 1
})
