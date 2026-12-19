/**
 * Asks the app to send the SMS that are due, every few minutes.
 *
 * The rules, the texts and BulkGate's credentials are the app's alone
 * (src/utils/smsSweep.ts), so unlike the other Lambdas this carries no copy of
 * anything. It signs a one-minute token with the realtime secret, for an
 * audience only /api/internal/sms-sweep/ takes. The secret is read on every
 * run, so a rotated one needs no deploy here.
 */
import { createHmac } from 'node:crypto'
import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'

const { APP_URL, REALTIME_SECRET_NAME } = process.env
const secrets = new SecretsManagerClient({})
/** Amplify answers or gives up within 30 seconds. */
const TIMEOUT_MS = 40_000

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

async function token() {
  const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: REALTIME_SECRET_NAME }))
  const now = Math.floor(Date.now() / 1000)
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ aud: 'sms-sweep', iat: now, exp: now + 60 })}`
  return `${body}.${createHmac('sha256', SecretString).update(body).digest('base64url')}`
}

export async function handler() {
  const response = await fetch(`${APP_URL}/api/internal/sms-sweep/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await token()}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const text = await response.text()
  // Throwing is what the alarm counts, and what /admin/errors lists.
  if (!response.ok) throw new Error(`The SMS sweep answered ${response.status}: ${text.slice(0, 300)}`)
  console.log(text)
  return JSON.parse(text)
}
