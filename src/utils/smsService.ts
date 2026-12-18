import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager'
import { retryAfterFreeze } from '@/utils/awsFreezeRetry'
import { isNotificationsEnabled } from '@/utils/emailService'
import { logEvent } from '@/utils/eventLogger'
import { log } from '@/utils/logger'
import { SITE_URL, STAGE } from '@/lib/site-url'
import { EventName } from '@/types/events'
import {
  BULKGATE_SECRET_NAME,
  RECIPIENT_ERRORS,
  parseBulkGateSecret,
  sendBulkGateSms,
  toBulkGateNumber,
  type BulkGateSecret,
} from '@/lib/bulkgate'

/**
 * SMS, through BulkGate (src/lib/bulkgate.ts). Like sendEmail it never throws,
 * and a route awaits it: Amplify freezes the function once it responds.
 *
 * Who gets one:
 *  - production: the recipient.
 *  - staging: only the admin's mobile (the secret's `testRecipient`). Its
 *    clients are test accounts, some on real people's numbers.
 *  - a local server, or NOTIFICATIONS_ENABLED off: nobody.
 *
 * Every attempt is an `sms_sent` row in EventLogs with its outcome (`sent`,
 * `skipped` and why, `failed` and BulkGate's error), never the number.
 */

export type SmsKind = 'first_offer'
export type SmsOutcome = 'sent' | 'skipped' | 'failed'

export interface SmsInput {
  /** E.164, as Clients.phoneNumber holds it. */
  to: string | undefined
  text: string
  kind: SmsKind
  /** Stable per message: a retry with the same key is not sent twice. */
  idempotencyKey: string
  clientId?: string
  garageId?: string
  requestId?: string
}

/** The text of the SMS a client gets when the first offer on a request arrives. */
export function firstOfferSmsText(requestId: string): string {
  return `NextService: Ήρθε η πρώτη προσφορά για το αίτημά σου! Δες την: ${SITE_URL}/r/${requestId}/`
}

// The credentials are read at run time, so a new token works without a
// rebuild; an instance keeps them for a while rather than ask on every SMS.
const SECRET_TTL_MS = 10 * 60_000
const SECRET_RETRY_MS = 60_000

let secretsClient: SecretsManagerClient | null = null
let cachedSecret: { secret: BulkGateSecret | null; until: number } | null = null

async function loadSecret(): Promise<BulkGateSecret | null> {
  if (cachedSecret && Date.now() < cachedSecret.until) return cachedSecret.secret
  let secret: BulkGateSecret | null = null
  let ttl = SECRET_TTL_MS
  try {
    secretsClient ??= retryAfterFreeze(new SecretsManagerClient({
      region: process.env.REGION || process.env.AWS_REGION || 'eu-central-1',
    }))
    const res = await secretsClient.send(new GetSecretValueCommand({ SecretId: BULKGATE_SECRET_NAME }))
    secret = parseBulkGateSecret(res.SecretString)
    if (!secret) log.warn('The BulkGate secret is not filled in yet: no SMS is sent', { secret: BULKGATE_SECRET_NAME })
  } catch (error) {
    ttl = SECRET_RETRY_MS
    const missing = error instanceof Error && error.name === 'ResourceNotFoundException'
    if (missing) log.warn('There is no BulkGate secret in this region: no SMS is sent', { secret: BULKGATE_SECRET_NAME })
    else log.error('Could not read the BulkGate secret', { secret: BULKGATE_SECRET_NAME, error })
  }
  cachedSecret = { secret, until: Date.now() + ttl }
  return secret
}

export async function sendSms(input: SmsInput): Promise<SmsOutcome> {
  let outcome: SmsOutcome = 'skipped'
  let reason: string | undefined
  let errorType: string | undefined

  try {
    const number = input.to ? toBulkGateNumber(input.to) : null
    if (!number) reason = 'no_number'
    else if (STAGE === 'local') reason = 'local'
    else if (!isNotificationsEnabled()) reason = 'notifications_off'
    else {
      const secret = await loadSecret()
      if (!secret) reason = 'not_configured'
      else if (STAGE === 'staging' && number !== toBulkGateNumber(secret.testRecipient ?? '')) reason = 'staging'
      else {
        const result = await sendBulkGateSms(secret, {
          number,
          text: input.text,
          idempotencyKey: input.idempotencyKey,
          tag: input.kind,
        })
        if (result.ok) {
          outcome = 'sent'
          log.info('SMS sent', { kind: input.kind, requestId: input.requestId, smsId: result.smsId, price: result.price })
        } else {
          outcome = 'failed'
          errorType = result.type
          const fields = { kind: input.kind, requestId: input.requestId, errorType: result.type, code: result.code, detail: result.message }
          // A number that cannot take an SMS is the recipient's; anything else
          // (credentials, credit, sender, BulkGate down) is ours to fix.
          if (RECIPIENT_ERRORS.has(result.type)) log.warn('BulkGate refused the SMS for its recipient', fields)
          else log.error('An SMS could not be sent', fields)
        }
      }
    }
  } catch (error) {
    outcome = 'failed'
    errorType = 'exception'
    log.error('An SMS could not be sent', { kind: input.kind, requestId: input.requestId, error })
  }

  await logEvent({
    eventName: EventName.SmsSent,
    actorType: 'system',
    clientId: input.clientId,
    garageId: input.garageId,
    requestId: input.requestId,
    source: 'smsService',
    metadata: {
      kind: input.kind,
      outcome,
      ...(reason ? { reason } : {}),
      ...(errorType ? { errorType } : {}),
    },
  })
  return outcome
}
