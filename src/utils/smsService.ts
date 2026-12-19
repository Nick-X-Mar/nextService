import { loadBulkGateSecret } from '@/utils/bulkgateSecret'
import { isNotificationsEnabled } from '@/utils/emailService'
import { logEvent } from '@/utils/eventLogger'
import { log } from '@/utils/logger'
import { refreshSmsCredit } from '@/utils/smsCredit'
import { STAGE } from '@/lib/site-url'
import type { SmsKind } from '@/lib/sms-texts'
import { EventName } from '@/types/events'
import { RECIPIENT_ERRORS, sendBulkGateSms, smsParts, toBulkGateNumber } from '@/lib/bulkgate'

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
 * When and to whom is the sweep's business (smsSweep.ts), its only caller.
 *
 * Every attempt is an `sms_sent` row in EventLogs with its outcome (`sent`,
 * `skipped` and why, `failed` and BulkGate's error), never the number. Whether
 * it arrived comes later, from BulkGate (api/webhooks/bulkgate).
 */

export type SmsOutcome = 'sent' | 'skipped' | 'failed'

/** `retry`: BulkGate was not there to take it, so the same SMS may be tried again. */
export interface SmsResult { outcome: SmsOutcome; retry: boolean }

export interface SmsInput {
  /** As Clients.phoneNumber or Garages.mobile holds it. */
  to: string | undefined
  text: string
  kind: SmsKind
  /** Stable per message: a retry with the same key is not sent twice. */
  idempotencyKey: string
  clientId?: string
  garageId?: string
  requestId?: string
}

export async function sendSms(input: SmsInput): Promise<SmsResult> {
  let outcome: SmsOutcome = 'skipped'
  let reason: string | undefined
  let errorType: string | undefined
  let smsId: string | undefined

  try {
    const number = input.to ? toBulkGateNumber(input.to) : null
    if (!number) reason = 'no_number'
    else if (STAGE === 'local') reason = 'local'
    else if (!isNotificationsEnabled()) reason = 'notifications_off'
    else {
      const secret = await loadBulkGateSecret()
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
          smsId = result.smsId
          log.info('SMS sent', { kind: input.kind, requestId: input.requestId, smsId: result.smsId })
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
      // What BulkGate's delivery report names it by, and what it is charged as.
      ...(smsId ? { smsId, parts: smsParts(input.text) } : {}),
    },
  })
  // Sending is what spends the credit: see whether it just ran low.
  if (outcome === 'sent') await refreshSmsCredit()
  return { outcome, retry: errorType === 'unreachable' || errorType === 'server_error' }
}
