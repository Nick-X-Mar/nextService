import { createHash, randomInt } from 'crypto'
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { ensureSmsMessagesTable } from '@/utils/ensureSmsMessagesTable'
import { SMS_TOKEN_LENGTH } from '@/lib/sms-texts'
import { TABLES } from '@/lib/tables'

/**
 * The code at the end of an SMS's link, and what it opens
 * (src/app/r/[token]/route.ts).
 *
 * Ten random letters and digits are 59 bits, as many as one SMS has room for:
 * with a few hundred alive there is no guessing one over the network. Only its
 * hash is stored, so the table opens nothing by itself. A client's link also
 * signs them in for a week: it went to the mobile on their account, which is
 * their password anyway, and people who tapped a link and met the login page
 * did not come back. A garage's never does: it opens every client's details.
 */

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const SIGNS_IN_FOR_MS = 7 * 86_400_000
/** After that it still finds the request, past the login page. */
const KEPT_FOR_MS = 60 * 86_400_000

export interface SmsLinkTarget {
  userType: 'client' | 'garage'
  userId: string
  requestId: string
  /** Where it leads, a path on this site. */
  path: string
}
export interface SmsLink extends SmsLinkTarget {
  signsInUntil?: string
}

const rowId = (token: string) => `link#${createHash('sha256').update(token).digest('hex')}`

export async function createSmsLink(target: SmsLinkTarget, now = Date.now()): Promise<string> {
  await ensureSmsMessagesTable()
  const token = Array.from({ length: SMS_TOKEN_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  await dynamoDB.send(new PutCommand({
    TableName: TABLES.SmsMessages,
    Item: {
      id: rowId(token),
      ...target,
      createdAt: new Date(now).toISOString(),
      ...(target.userType === 'client' ? { signsInUntil: new Date(now + SIGNS_IN_FOR_MS).toISOString() } : {}),
      expiresAt: Math.floor((now + KEPT_FOR_MS) / 1000),
    },
  }))
  return token
}

export async function readSmsLink(token: string): Promise<SmsLink | null> {
  if (token.length !== SMS_TOKEN_LENGTH || !/^[0-9A-Za-z]+$/.test(token)) return null
  await ensureSmsMessagesTable()
  const res = await dynamoDB.send(new GetCommand({ TableName: TABLES.SmsMessages, Key: { id: rowId(token) } }))
  return (res.Item as SmsLink | undefined) ?? null
}
