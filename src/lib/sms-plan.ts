import { garageTakesCategory } from '../types/businessTypes'
import type { SmsKind } from './sms-texts'

/**
 * Which SMS a pending request calls for right now, and to whom: the product
 * rules, with no database and no clock of their own, so the tests can ask
 * about any moment. The sweep (src/utils/smsSweep.ts) reads the rows, asks
 * this every few minutes and sends what it has not sent before.
 *
 * To the client:
 *  - `offer`: an offer they have not opened. One until they open the request,
 *    however many come meanwhile: they will see them together.
 *  - `chat_client`: a garage's message unread for 15 minutes. One per garage
 *    until they read or answer it.
 *  - `offer_reminder`: the day after the last offer, once, if they neither
 *    booked nor wrote to any garage.
 * To the garages:
 *  - `new_request`: to those that take the job (garageTakesCategory: paintwork
 *    to the Φανοποιεία, everything else to the Συνεργεία).
 *  - `chat_garage`: a client's message unanswered for 15 minutes, read or not.
 *    One per conversation until the garage answers.
 *  - `no_offers`: a day with no offer from anyone, once, to the same garages.
 *
 * Booked or cancelled, a request calls for none. Nothing older than its window
 * is ever sent, so switching SMS on does not dig up last month's.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const UNANSWERED_AFTER = 15 * MINUTE
/** Long enough for an evening's to go out in the morning. */
const NEWS_WINDOW = 24 * HOUR
const DAY_AFTER = { from: 24 * HOUR, to: 72 * HOUR }

export interface PlanRequest {
  id: string
  clientId?: string
  category?: string
  status: string
  createdAt: string
  clientOffersSeenAt?: string
  /** By garage: when the client last read its thread. */
  clientReadAt?: Record<string, string>
}
export interface PlanOffer { garageId: string; createdAt: string; status: string }
export interface PlanMessage { garageId: string; senderType: string; timestamp: string }
export interface PlanGarage { id: string; businessTypes?: unknown }

export interface PlannedSms {
  /** The same for as long as it would be the same SMS again. */
  key: string
  kind: SmsKind
  requestId: string
  to: { type: 'client' | 'garage'; id: string }
  /** The garage whose conversation it is about. */
  garageId?: string
  offerCount?: number
}

export function planSms({ request, offers, messages, garages, declinedBy, now }: {
  request: PlanRequest
  offers: PlanOffer[]
  messages: PlanMessage[]
  /** The active ones. */
  garages: PlanGarage[]
  declinedBy: ReadonlySet<string>
  now: Date
}): PlannedSms[] {
  if (request.status !== 'pending') return []
  const age = (iso: string) => now.getTime() - Date.parse(iso)
  const plan: PlannedSms[] = []
  const id = request.id

  const threads = new Map<string, PlanMessage[]>()
  for (const message of [...messages].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    threads.set(message.garageId, [...(threads.get(message.garageId) ?? []), message])
  }
  /** What the other side said since `since` ('' for ever), if it has waited long enough and is not old news. */
  const waiting = (thread: PlanMessage[], from: 'client' | 'garage', since: string) => {
    const unanswered = thread.filter((m) => m.senderType === from && m.timestamp > since)
    return unanswered.length > 0
      && age(unanswered[0].timestamp) >= UNANSWERED_AFTER
      && age(unanswered[unanswered.length - 1].timestamp) <= NEWS_WINDOW
  }
  const lastFrom = (thread: PlanMessage[], from: 'client' | 'garage') =>
    thread.filter((m) => m.senderType === from).at(-1)?.timestamp ?? ''

  if (request.clientId) {
    const to = { type: 'client' as const, id: request.clientId }
    const live = offers.filter((o) => o.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const seenAt = request.clientOffersSeenAt ?? ''

    if (live.some((o) => o.createdAt > seenAt && age(o.createdAt) <= NEWS_WINDOW)) {
      plan.push({ key: `offer#${id}#${seenAt || 'never'}`, kind: 'offer', requestId: id, to })
    }

    for (const [garageId, thread] of threads) {
      const read = request.clientReadAt?.[garageId] ?? ''
      const answered = lastFrom(thread, 'client')
      const since = read > answered ? read : answered
      if (waiting(thread, 'garage', since)) {
        plan.push({ key: `chat_client#${id}#${garageId}#${since || 'never'}`, kind: 'chat_client', requestId: id, to, garageId })
      }
    }

    const newest = live.at(-1)
    const wroteBack = live.length > 0
      && messages.some((m) => m.senderType === 'client' && m.timestamp > live[0].createdAt)
    if (newest && !wroteBack && age(newest.createdAt) >= DAY_AFTER.from && age(newest.createdAt) <= DAY_AFTER.to) {
      plan.push({ key: `offer_reminder#${id}`, kind: 'offer_reminder', requestId: id, to, offerCount: live.length })
    }
  }

  const isNew = age(request.createdAt) <= NEWS_WINDOW
  const isIgnored = offers.length === 0 && age(request.createdAt) >= DAY_AFTER.from && age(request.createdAt) <= DAY_AFTER.to
  for (const garage of garages) {
    if (declinedBy.has(garage.id)) continue
    const to = { type: 'garage' as const, id: garage.id }
    const thread = threads.get(garage.id) ?? []
    const answered = lastFrom(thread, 'garage')

    if (waiting(thread, 'client', answered)) {
      plan.push({ key: `chat_garage#${id}#${garage.id}#${answered || 'never'}`, kind: 'chat_garage', requestId: id, to, garageId: garage.id })
    }
    if (!garageTakesCategory(garage.businessTypes, request.category)) continue
    // It has already quoted, or asked the client something: it knows.
    if (answered || offers.some((o) => o.garageId === garage.id)) continue
    if (isNew) plan.push({ key: `new_request#${id}#${garage.id}`, kind: 'new_request', requestId: id, to })
    else if (isIgnored) plan.push({ key: `no_offers#${id}#${garage.id}`, kind: 'no_offers', requestId: id, to })
  }
  return plan
}

/** SMS go out 09:00–21:00 in Athens; what the night brings waits for the morning. */
export const SMS_HOURS = { from: 9, to: 21 }

export function isSmsHour(now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', hourCycle: 'h23' }).format(now))
  return hour >= SMS_HOURS.from && hour < SMS_HOURS.to
}

/** A client gets this many SMS a day, an hour apart, whatever happens on their requests. Garages have no limit. */
export const CLIENT_SMS_PER_DAY = 2
export const CLIENT_SMS_GAP_MS = HOUR

/** What matters most to a client goes first, when only one may. */
export const CLIENT_SMS_ORDER: SmsKind[] = ['offer', 'chat_client', 'offer_reminder']

/** Whether a client who was texted at these times today may be texted again. */
export function mayTextClient(sentToday: string[], now: Date): boolean {
  return sentToday.length < CLIENT_SMS_PER_DAY
    && sentToday.every((at) => now.getTime() - Date.parse(at) >= CLIENT_SMS_GAP_MS)
}
