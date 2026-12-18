import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { loadBulkGateSecret } from '@/utils/bulkgateSecret'
import { dynamoDB } from '@/utils/dynamoService'
import { sendEmail } from '@/utils/emailService'
import { ensureSiteContentTable } from '@/utils/ensureSiteContentTable'
import { logEvent } from '@/utils/eventLogger'
import { log } from '@/utils/logger'
import { createTtlCache } from '@/utils/ttlCache'
import { getBulkGateCredit } from '@/lib/bulkgate'
import { STAGE } from '@/lib/site-url'
import { CREDIT_EUR, isWorseLevel, smsCreditLevel, type SmsCredit, type SmsCreditLevel } from '@/lib/sms-credit'
import { TABLES } from '@/lib/tables'
import { EmailTemplate, EventName } from '@/types/events'

/**
 * What is left in the BulkGate wallet, and the email to the admin when it
 * drops a level: under 5€, under 1€, not enough for one SMS
 * (src/lib/sms-credit.ts).
 *
 * The balance is read after every SMS and every delivery report, which is when
 * it moves, and while the admin is open (its banner and /admin/sms/), which
 * also catches a top-up and whatever else spends from the same wallet. Both
 * stages share the wallet; each remembers the level it last told about.
 */

const cache = createTtlCache<SmsCredit | null>(5 * 60_000)

/** Null when there is nothing to ask with (local, secret not filled in) or BulkGate did not answer. */
export function smsCredit(): Promise<SmsCredit | null> {
  return cache.getOrCompute('credit', readCredit)
}

/** The same, asked again now. Never throws; await it. */
export function refreshSmsCredit(): Promise<SmsCredit | null> {
  cache.invalidate('credit')
  return smsCredit()
}

async function readCredit(): Promise<SmsCredit | null> {
  if (STAGE === 'local') return null
  try {
    const secret = await loadBulkGateSecret()
    if (!secret) return null
    const credit = await getBulkGateCredit(secret)
    if (credit === null) {
      log.warn('BulkGate did not say how much SMS credit is left')
      return null
    }
    await noteSmsCreditLevel(credit)
    return describeCredit(credit)
  } catch (error) {
    log.error('Could not check the SMS credit', { error })
    return null
  }
}

function describeCredit(credit: number): SmsCredit {
  return {
    credit,
    eur: Math.round(credit * CREDIT_EUR * 100) / 100,
    smsLeft: Math.floor(credit),
    level: smsCreditLevel(credit),
    checkedAt: new Date().toISOString(),
  }
}

const LEVEL_KEY = 'sms:credit-level'

const LEVEL_WORDS: Record<Exclude<SmsCreditLevel, 'ok'>, string> = {
  low: 'έπεσε κάτω από 5€',
  critical: 'έπεσε κάτω από 1€',
  empty: 'τελείωσε',
}

/**
 * Emails the admin when the level got worse since the last look, once: the
 * level is stored with a conditional write, so of two servers that notice
 * together one sends. A top-up stores the better level silently, and the next
 * drop is told again.
 */
export async function noteSmsCreditLevel(credit: number): Promise<void> {
  const level = smsCreditLevel(credit)
  await ensureSiteContentTable()
  const res = await dynamoDB.send(new GetCommand({
    TableName: TABLES.SiteContent,
    Key: { pageKey: LEVEL_KEY },
    ConsistentRead: true,
  }))
  const before = (res.Item?.level as SmsCreditLevel | undefined) ?? 'ok'
  if (before === level) return
  try {
    await dynamoDB.send(new UpdateCommand({
      TableName: TABLES.SiteContent,
      Key: { pageKey: LEVEL_KEY },
      UpdateExpression: 'SET #level = :level, updatedAt = :now',
      ConditionExpression: res.Item ? '#level = :before' : 'attribute_not_exists(pageKey)',
      ExpressionAttributeNames: { '#level': 'level' },
      ExpressionAttributeValues: {
        ':level': level,
        ':now': new Date().toISOString(),
        ...(res.Item ? { ':before': before } : {}),
      },
    }))
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return
    throw error
  }
  if (level === 'ok' || !isWorseLevel(level, before)) return

  const { eur, smsLeft } = describeCredit(credit)
  await logEvent({
    eventName: EventName.SmsCreditDropped,
    actorType: 'system',
    source: 'smsCredit',
    metadata: { level, credit },
  })
  const adminEmail = process.env.ADMIN_EMAIL
  if (!adminEmail) return
  await sendEmail({
    to: adminEmail,
    templateName: EmailTemplate.AdminSmsCredit,
    variables: {
      state: LEVEL_WORDS[level],
      balance: `${eur.toFixed(2).replace('.', ',')}€`,
      smsLeft: String(smsLeft),
    },
    triggerEvent: EventName.SmsCreditDropped,
  })
}
