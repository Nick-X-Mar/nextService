/**
 * BulkGate's HTTP API (https://www.bulkgate.com/en/docs/simple-api/simple-transactional/),
 * one transactional SMS per call. No app imports, so a script can use it as is:
 * src/utils/smsService.ts decides whether and to whom; this only sends.
 */

export interface BulkGateCredentials {
  applicationId: string
  applicationToken: string
}

export interface BulkGateMessage {
  /** International format, digits only: 306912345678. */
  number: string
  text: string
  /** The same key on a retry makes BulkGate drop the repeat. */
  idempotencyKey: string
  /** Shows in BulkGate's reports, e.g. "first_offer". */
  tag?: string
}

export type BulkGateResult =
  | { ok: true; smsId: string }
  | { ok: false; type: string; code?: number; message: string }

/**
 * The Secrets Manager secret holding the credentials, one per stage's region
 * (CDK makes it in the Amplify stack; its value is typed in by hand):
 * `{"applicationId": "…", "applicationToken": "…", "testRecipient": "+30…"}`.
 * `testRecipient` is the admin's mobile: the only number staging texts, and
 * the one scripts/send-test-sms.ts uses.
 */
export const BULKGATE_SECRET_NAME = 'nextservice/bulkgate'

export interface BulkGateSecret extends BulkGateCredentials {
  testRecipient?: string
}

/** The secret's JSON, or null while it still holds CDK's placeholder. */
export function parseBulkGateSecret(raw: string | undefined): BulkGateSecret | null {
  if (!raw) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const applicationId = typeof v.applicationId === 'number' ? String(v.applicationId) : v.applicationId
  if (typeof applicationId !== 'string' || !applicationId.trim()) return null
  if (typeof v.applicationToken !== 'string' || !v.applicationToken.trim()) return null
  return {
    applicationId: applicationId.trim(),
    applicationToken: v.applicationToken.trim(),
    ...(typeof v.testRecipient === 'string' && v.testRecipient.trim() ? { testRecipient: v.testRecipient.trim() } : {}),
  }
}

/** What every SMS is sent as: the name the phone shows instead of a number. */
export const SMS_SENDER = 'NextService'

const PATH = '/api/1.0/simple/transactional'
const INFO_PATH = '/api/1.0/simple/info'
const HOSTS = ['https://portal.bulkgate.com', 'https://backup1.bulkgate.com']
const TIMEOUT_MS = 8_000

/**
 * Errors about the recipient, not about us: a number that cannot receive SMS,
 * one that opted out at BulkGate, a repeat within 5 minutes.
 */
export const RECIPIENT_ERRORS = new Set([
  'invalid_phone_number',
  'blacklisted_number',
  'duplicity_message',
])

/**
 * A stored phone number as BulkGate takes it, digits with the country code, or
 * null when it cannot get an SMS. Clients are stored with +30, garages and
 * some older clients without; a garage may have given a landline.
 */
export function toBulkGateNumber(stored: string): string | null {
  const international = /^\s*(\+|00)/.test(stored)
  const digits = stored.replace(/\D/g, '').replace(/^00/, '')
  if (/^69\d{8}$/.test(digits)) return `30${digits}`
  if (digits.startsWith('30') && digits.length === 12) return digits.startsWith('3069') ? digits : null
  return international && digits.length >= 10 && digits.length <= 15 ? digits : null
}

/**
 * Sends one SMS. Greek needs Unicode: 70 characters a part instead of 160
 * (67 once split). Falls back to BulkGate's backup server when the main one
 * cannot be reached, as its docs ask; the idempotency key keeps that from
 * sending twice. Never throws.
 */
export async function sendBulkGateSms(
  credentials: BulkGateCredentials,
  message: BulkGateMessage,
): Promise<BulkGateResult> {
  const body = JSON.stringify({
    application_id: credentials.applicationId,
    application_token: credentials.applicationToken,
    number: message.number,
    text: message.text,
    unicode: true,
    sender_id: 'gText',
    sender_id_value: SMS_SENDER,
    duplicates_check: 'on',
    ...(message.tag ? { tag: message.tag } : {}),
  })

  let lastFailure: BulkGateResult = { ok: false, type: 'unreachable', message: 'BulkGate was not reached' }
  for (const host of HOSTS) {
    let response: Response
    try {
      response = await fetch(`${host}${PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': message.idempotencyKey },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (err) {
      lastFailure = { ok: false, type: 'unreachable', message: err instanceof Error ? err.message : String(err) }
      continue
    }
    if (response.status >= 500) {
      lastFailure = { ok: false, type: 'server_error', code: response.status, message: `HTTP ${response.status}` }
      continue
    }
    return readResult(response)
  }
  return lastFailure
}

/**
 * How many SMS a Unicode text is sent, and charged, as: one up to 70
 * characters, then 67 to a part.
 */
export function smsParts(text: string): number {
  return text.length <= 70 ? 1 : Math.ceil(text.length / 67)
}

/** The wallet's balance in credits, or null when BulkGate does not say. Never throws. */
export async function getBulkGateCredit(credentials: BulkGateCredentials): Promise<number | null> {
  try {
    const response = await fetch(`${HOSTS[0]}${INFO_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ application_id: credentials.applicationId, application_token: credentials.applicationToken }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const json = await response.json() as { data?: { credit?: unknown } }
    return typeof json.data?.credit === 'number' ? json.data.credit : null
  } catch {
    return null
  }
}

async function readResult(response: Response): Promise<BulkGateResult> {
  let json: Record<string, unknown>
  try {
    json = await response.json() as Record<string, unknown>
  } catch {
    return { ok: false, type: 'bad_response', code: response.status, message: `HTTP ${response.status}, not JSON` }
  }
  const data = json.data as Record<string, unknown> | undefined
  if (data && (data.status === 'accepted' || data.status === 'scheduled' || data.status === 'sent')) {
    // Its `price` and `credit` are 0 at this point, whatever is left: the
    // price comes with the delivery report, the balance from getBulkGateCredit.
    return { ok: true, smsId: String(data.sms_id ?? '') }
  }
  return {
    ok: false,
    type: typeof json.type === 'string' ? json.type : typeof data?.status === 'string' ? data.status : 'unknown_error',
    ...(typeof json.code === 'number' ? { code: json.code } : {}),
    message: typeof json.error === 'string' ? json.error : `HTTP ${response.status}`,
  }
}
