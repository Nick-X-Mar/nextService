/**
 * The admin's activity view (/admin/activity, and a request's timeline): EventLogs
 * rows read back as lines a person can follow. Pure: the route reads the rows and the
 * names, this words and groups them.
 */
import { getCategoryText } from '@/utils/categoryLabels'
import type { EventLogRecord } from '@/types/events'

export type ActivityTone = 'good' | 'bad' | 'neutral'

export interface ActivityLine {
  at: string
  /** Who did it, by name when known ("Γιάννης", "Συνεργείο Καραμπάλης", "System"). */
  who: string
  text: string
  tone: ActivityTone
}

/** Everything that happened on one request, or to one account with no request in it. */
export interface ActivityThread {
  key: string
  title: string
  subtitle?: string
  href?: string
  lastAt: string
  lines: ActivityLine[]
}

/** One visitor of the request form, by the daily visitor key. */
export interface FormVisitor {
  visitId: string
  firstAt: string
  lastAt: string
  landing?: string
  referrer?: string
  from?: string
  mobile?: boolean
  category?: string
  car?: string
  /** How far they got. */
  furthest: 'visit' | 'step1' | 'step2' | 'sent'
  /** The last estimate they were shown: a price, or none. */
  estimate?: { found: boolean; price?: number }
  /** Step 2's fields, in the order they were first filled. */
  step2Fields: string[]
  requestId?: string
  ended: string
  lines: ActivityLine[]
}

export interface ActivityTotals {
  visitors: number
  formVisitors: number
  reachedStep2: number
  requestsSent: number
  smsSent: number
  smsOpened: number
  offersViewed: number
  bookings: number
}

export interface ActivityReport {
  day: string
  totals: ActivityTotals
  threads: ActivityThread[]
  visitors: FormVisitor[]
  /** Visits that went nowhere near the form, by the page they landed on. */
  otherVisits: { path: string; count: number }[]
}

/** The names a route resolved for the ids it found. */
export interface ActivityNames {
  clients: Map<string, { name: string }>
  garages: Map<string, { name: string }>
  requests: Map<string, { title: string; clientId?: string }>
}

/** Events of someone not (yet) known by an account, grouped by visitor: the form, a refused sign-in. */
const VISITOR_EVENTS = new Set([
  'visit_started', 'category_selected', 'car_details_started', 'car_details_completed', 'car_specs_started',
  'form_field_filled', 'form_step_left', 'price_estimated', 'service_request_submitted', 'service_request_failed',
  'login_failed',
])

/** Too frequent or too internal to be worth a line. */
const QUIET_EVENTS = new Set(['admin_test_email', 'sms_credit_dropped'])

const SMS_KINDS: Record<string, string> = {
  offer: 'new offer',
  chat_client: 'unread message from a garage',
  offer_reminder: 'offers waiting',
  new_request: 'new request',
  chat_garage: 'client waiting for an answer',
  no_offers: 'no offers after a day',
}

const STEP2_FIELDS: Record<string, string> = {
  email: 'email',
  phone: 'mobile',
  terms: 'terms',
  license_photo: 'άδεια photo',
  vin: 'VIN',
  engine_number: 'engine no.',
  damage_photos: 'damage photos',
  signed_in: 'signed in',
  email_taken: 'email already registered',
  submit_blocked: 'tapped the grey button',
}

/** A request page: /requests/<clientId>/details/<requestId>/ */
const REQUEST_PAGE = /\/requests\/[^/]+\/details\/(sr-[0-9a-f-]{36})\//

const meta = (e: EventLogRecord) => (e.metadata ?? {}) as Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const euro = (v: unknown) => (typeof v === 'number' ? `${v}€` : '')

export function duration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  return m < 60 ? `${m}m ${seconds % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}

function stepName(step: unknown) {
  return step === 'car_specs' ? 'step 2' : 'step 1'
}

/** "VW Polo 2019 · 1400cc petrol" from a price lookup, or "VW Polo" from step 1. */
function carOf(e: EventLogRecord): string {
  const m = meta(e)
  const engine = [m.cc ? `${m.cc}cc` : '', str(m.fuel), m.turbo ? 'turbo' : '', m.x4 ? '4x4' : ''].filter(Boolean).join(' ')
  const name = [str(m.brand), str(m.model), m.year ? String(m.year) : ''].filter(Boolean).join(' ')
  return [name, engine].filter(Boolean).join(' · ')
}

/** One event, worded. `null` for the ones not worth a line. */
export function describeEvent(e: EventLogRecord): { text: string; tone: ActivityTone } | null {
  const m = meta(e)
  const say = (text: string, tone: ActivityTone = 'neutral') => ({ text, tone })
  switch (e.eventName) {
    case 'visit_started': {
      const via = m.from === 'sms' ? ' from an SMS' : m.from === 'push' ? ' from a notification' : m.referrer ? ` from ${str(m.referrer)}` : ''
      return say(`Opened ${str(m.path) || 'a page'}${via}${m.mobile ? ' (phone)' : ''}`)
    }
    case 'category_selected': return say(`Picked ${getCategoryText(str(m.category))}`)
    case 'car_details_started': return say('Opened step 1 (the car)')
    case 'car_details_completed': return say(`Finished step 1: ${[str(m.brand), str(m.model)].filter(Boolean).join(' ')}`)
    case 'car_specs_started': return say('Opened step 2 (άδεια or photos, contact details)')
    case 'form_field_filled':
      return m.field === 'submit_blocked' ? say('Tapped the grey send button: something was missing', 'bad') : null
    case 'form_step_left': {
      const after = `after ${duration(Number(m.seconds) || 0)}`
      if (m.how === 'closed') return say(`Left ${stepName(m.step)} ${after}: closed the page`, 'bad')
      const to = str(m.to)
      const where = to.startsWith('/car-details') ? 'went back to step 1' : to === '/' ? 'went to the homepage' : `went to ${to}`
      return say(`Left ${stepName(m.step)} ${after}: ${where}`, 'bad')
    }
    case 'price_estimated':
      return m.found
        ? say(`Saw the estimate: from ${euro(m.price)} + ΦΠΑ (${m.pastJobs} past job${m.pastJobs === 1 ? '' : 's'}) for ${carOf(e)}`)
        : say(`No estimate for ${carOf(e)}`)
    case 'service_request_submitted': return say('Sent the request', 'good')
    case 'service_request_failed': return say(`Could not send the request: ${str(m.error) || `error ${m.status}`}`, 'bad')
    case 'client_registered': return say('Registered')
    case 'client_login': return say(e.source === 'sms-link' ? 'Signed in by an SMS link' : 'Signed in')
    case 'login_failed': return say(`Sign-in refused (${str(m.userType)}): ${str(m.error) || `error ${m.status}`}`, 'bad')
    case 'garage_registered': return say('Registered as a garage')
    case 'garage_login': return say('Signed in')
    case 'garage_login_pending_validation': return say('Signed in, still awaiting approval')
    case 'garage_validated': return say('Approved', 'good')
    case 'garage_edited_by_admin': return say('Details edited by the admin')
    case 'garage_commission_rate_changed': return say('Commission rate changed')
    case 'commission_outcome_reviewed': return say('Outcome reviewed by the admin')
    case 'guest_registered_from_request': return say('Account created from the request form')
    case 'guest_merge_requested': return say('Asked to join an existing account')
    case 'guest_merged_into_account': return say('Joined an existing account')
    case 'damage_photos_uploaded': return say('Uploaded damage photos')
    case 'client_availability_dates_submitted': return say('Proposed dates')
    case 'offer_client_availability_proposed': return say('Proposed other days for an offer')
    case 'request_details_changed': return say('Changed the request details')
    case 'garage_viewed_available_requests': return say('Looked at the request feed')
    case 'garage_viewed_request_details': return say('Opened the request')
    case 'garage_viewed_client_contact': return say("Viewed the client's contact details")
    case 'client_viewed_garage_profile': return say('Viewed a garage profile')
    case 'chat_message_sent': return say('Sent a chat message')
    case 'offer_created': return say(`Sent an offer: ${euro(m.offerAmount)} + ΦΠΑ`, 'good')
    case 'offer_updated':
      return say(`${m.onBehalfOfGarage ? 'Admin changed the offer' : 'Changed the offer'}: ${euro(m.offerAmount)} + ΦΠΑ`)
    case 'client_viewed_offers': return say(`Opened the offers (${m.offers} live)`)
    case 'booking_started':
      return m.outcome === 'no_day'
        ? say('Pressed to book without picking a day', 'bad')
        : say(m.outcome === 'payment' ? 'Pressed to book: the payment opened' : 'Pressed to book: the confirmation opened')
    case 'booking_sheet_closed': return say('Closed the confirmation without booking', 'bad')
    case 'offer_accepted': return say('Booked', 'good')
    case 'offer_accept_failed': return say(`Booking refused: ${str(m.error) || `error ${m.status}`}`, 'bad')
    case 'offer_rejected': return say('Offer rejected')
    case 'garage_declined_request': return say('Declined the request')
    case 'appointment_scheduled': return say('Appointment scheduled', 'good')
    case 'service_completed': return say('Job confirmed as done', 'good')
    case 'service_cancelled': return say('Request cancelled', 'bad')
    case 'appointment_cancelled': return say('Appointment cancelled', 'bad')
    case 'payment_initiated': return say('Payment started')
    case 'payment_succeeded': return say('Payment succeeded', 'good')
    case 'payment_failed': return say('Payment failed', 'bad')
    case 'payment_abandoned': return say('Payment abandoned', 'bad')
    case 'wallet_credited': return say('Wallet credited')
    case 'garage_settlement_declared': return say('Declared a payment to NextService')
    case 'garage_settlement_reviewed': return say('Payment to NextService reviewed')
    case 'password_reset_requested': return say('Asked for a password reset')
    case 'password_reset_completed': return say('Reset the password')
    case 'account_deleted': return say('Closed the account', 'bad')
    case 'account_data_exported': return say('Downloaded their data')
    case 'sms_sent': {
      const kind = SMS_KINDS[str(m.kind)] ?? str(m.kind).replace(/_/g, ' ')
      return m.outcome === 'sent'
        ? say(`SMS sent (${kind})`)
        : say(`SMS not sent (${kind}): ${str(m.reason) || str(m.errorType) || str(m.outcome)}`, m.outcome === 'failed' ? 'bad' : 'neutral')
    }
    case 'sms_delivery_reported':
      return m.status === 'delivered' ? say('SMS delivered') : m.status === 'undelivered' ? say('SMS not delivered', 'bad') : null
    case 'sms_link_opened': {
      if (m.preview) return say("SMS link fetched by the phone's preview, not opened by a person")
      switch (m.outcome) {
        case 'signed_in': return say('Opened the SMS link (it signed them in)', 'good')
        case 'signed_in_already': return say('Opened the SMS link', 'good')
        case 'login': return say('Opened the SMS link: sent to the login page')
        case 'other_account': return say('Opened the SMS link signed in as someone else', 'bad')
        default: return say(`Opened an SMS link (${str(m.outcome)})`)
      }
    }
    case 'push_sent': {
      const kind = str(m.kind) || 'notification'
      const failed = Number(m.failed) || 0
      return say(`Notification (${kind}) to ${m.devices} device${m.devices === 1 ? '' : 's'}${failed ? `, ${failed} refused` : ''}`)
    }
    default:
      return QUIET_EVENTS.has(e.eventName) ? null : say(e.eventName.replace(/_/g, ' '))
  }
}

function whoOf(e: EventLogRecord, names: ActivityNames): string {
  if (e.actorType === 'admin') return 'Admin'
  if (e.actorType === 'system') return 'System'
  if (e.actorType === 'garage') return names.garages.get(e.garageId ?? e.actorId ?? '')?.name ?? 'A garage'
  const client = names.clients.get(e.clientId ?? e.actorId ?? '')
  return client?.name ?? (e.clientId || e.actorId ? 'The client' : 'A visitor')
}

function line(e: EventLogRecord, names: ActivityNames): ActivityLine | null {
  const said = describeEvent(e)
  return said ? { at: e.timestamp, who: whoOf(e, names), ...said } : null
}

/** A run of the same line (a garage refreshing its feed) reads as one. */
function collapse(lines: ActivityLine[]): ActivityLine[] {
  return lines.filter((l, i) => i === 0 || l.text !== lines[i - 1].text || l.who !== lines[i - 1].who)
}

/** The delivery reports carry only the SMS id: they go where their SMS went. */
function placeDeliveryReports(events: EventLogRecord[]): EventLogRecord[] {
  const sent = new Map<string, EventLogRecord>()
  for (const e of events) {
    const smsId = str(meta(e).smsId)
    if (e.eventName === 'sms_sent' && smsId) sent.set(smsId, e)
  }
  return events.map((e) => {
    if (e.eventName !== 'sms_delivery_reported') return e
    const sms = sent.get(str(meta(e).smsId))
    return sms ? { ...e, requestId: sms.requestId, clientId: sms.clientId, garageId: sms.garageId } : e
  })
}

export function buildActivity(day: string, events: EventLogRecord[], names: ActivityNames): ActivityReport {
  const sorted = placeDeliveryReports(events).sort((a, b) => a.timestamp.localeCompare(b.timestamp))

  const threads = new Map<string, ActivityThread>()
  const visits = new Map<string, EventLogRecord[]>()

  const threadFor = (e: EventLogRecord): ActivityThread | null => {
    const requestId = e.requestId
      ?? (e.eventName === 'visit_started' ? REQUEST_PAGE.exec(str(meta(e).path))?.[1] : undefined)
    if (requestId) {
      const known = names.requests.get(requestId)
      const client = names.clients.get(known?.clientId ?? e.clientId ?? '')
      return threads.get(requestId) ?? threads.set(requestId, {
        key: requestId,
        title: known?.title ?? requestId,
        subtitle: client?.name,
        href: `/admin/requests/${requestId}/`,
        lastAt: e.timestamp,
        lines: [],
      }).get(requestId)!
    }
    if (e.garageId || e.actorType === 'garage') {
      const id = e.garageId ?? e.actorId ?? ''
      const key = `garage:${id}`
      return threads.get(key) ?? threads.set(key, {
        key, title: names.garages.get(id)?.name ?? 'A garage', subtitle: 'Garage', href: `/admin/garages/${id}/`, lastAt: e.timestamp, lines: [],
      }).get(key)!
    }
    if (e.clientId) {
      const key = `client:${e.clientId}`
      return threads.get(key) ?? threads.set(key, {
        key, title: names.clients.get(e.clientId)?.name ?? 'A client', subtitle: 'Client', href: `/admin/users/${e.clientId}/`, lastAt: e.timestamp, lines: [],
      }).get(key)!
    }
    return null
  }

  for (const e of sorted) {
    const onRequestPage = e.eventName === 'visit_started' && REQUEST_PAGE.test(str(meta(e).path))
    if (VISITOR_EVENTS.has(e.eventName) && e.visitId && !onRequestPage) {
      visits.set(e.visitId, [...(visits.get(e.visitId) ?? []), e])
      // A sent request starts its own story too.
      if (e.eventName !== 'service_request_submitted') continue
    }
    const thread = threadFor(e)
    const said = thread && line(e, names)
    if (thread && said) {
      thread.lines.push(said)
      thread.lastAt = e.timestamp
    }
  }

  const visitors: FormVisitor[] = []
  const otherVisits = new Map<string, number>()
  for (const [visitId, evs] of visits) {
    const kinds = new Set(evs.map((e) => e.eventName))
    if (kinds.size === 1 && kinds.has('visit_started')) {
      const path = str(meta(evs[0]).path) || '?'
      otherVisits.set(path, (otherVisits.get(path) ?? 0) + 1)
      continue
    }
    visitors.push(formVisitor(visitId, evs, names))
  }

  const unique = (eventName: string, key: (e: EventLogRecord) => string | undefined) =>
    new Set(sorted.filter((e) => e.eventName === eventName).map(key).filter(Boolean)).size

  return {
    day,
    totals: {
      visitors: unique('visit_started', (e) => e.visitId),
      formVisitors: new Set(sorted.filter((e) => e.eventName === 'car_details_started' || e.eventName === 'category_selected').map((e) => e.visitId).filter(Boolean)).size,
      reachedStep2: unique('car_specs_started', (e) => e.visitId),
      requestsSent: sorted.filter((e) => e.eventName === 'service_request_submitted').length,
      smsSent: sorted.filter((e) => e.eventName === 'sms_sent' && meta(e).outcome === 'sent').length,
      smsOpened: sorted.filter((e) => e.eventName === 'sms_link_opened' && !meta(e).preview).length,
      offersViewed: unique('client_viewed_offers', (e) => e.requestId),
      bookings: sorted.filter((e) => e.eventName === 'offer_accepted').length,
    },
    threads: [...threads.values()]
      .map((t) => ({ ...t, lines: collapse(t.lines) }))
      .filter((t) => t.lines.length > 0)
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
    visitors: visitors.sort((a, b) => b.lastAt.localeCompare(a.lastAt)),
    otherVisits: [...otherVisits].map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count),
  }
}

function formVisitor(visitId: string, evs: EventLogRecord[], names: ActivityNames): FormVisitor {
  const first = (eventName: string) => evs.find((e) => e.eventName === eventName)
  const last = (eventName: string) => [...evs].reverse().find((e) => e.eventName === eventName)
  const visit = first('visit_started')
  const estimate = last('price_estimated')
  const sent = last('service_request_submitted')
  const leftLast = last('form_step_left')
  const category = evs.map((e) => str(meta(e).category)).find(Boolean)

  const step2Fields: string[] = []
  for (const e of evs) {
    const m = meta(e)
    if (e.eventName === 'form_field_filled' && m.step === 'car_specs') {
      const label = STEP2_FIELDS[str(m.field)] ?? str(m.field)
      if (!step2Fields.includes(label)) step2Fields.push(label)
    }
  }

  const furthest: FormVisitor['furthest'] = sent ? 'sent'
    : first('car_specs_started') ? 'step2'
    : first('car_details_started') || first('category_selected') ? 'step1'
    : 'visit'

  let ended: string
  if (sent) ended = 'Sent the request'
  else if (leftLast && leftLast.timestamp >= (evs[evs.length - 1]?.timestamp ?? '')) ended = describeEvent(leftLast)!.text
  else if (leftLast) ended = `${describeEvent(leftLast)!.text}, then stopped`
  else ended = 'Stopped (no exit recorded)'

  // Step 1's fields come back each time the step reopens: only the moves are lines.
  const lines = collapse(evs.flatMap((e) => line(e, names) ?? []))
  return {
    visitId,
    firstAt: evs[0].timestamp,
    lastAt: evs[evs.length - 1].timestamp,
    landing: visit ? str(meta(visit).path) : undefined,
    referrer: visit ? str(meta(visit).referrer) || undefined : undefined,
    from: visit ? str(meta(visit).from) || undefined : undefined,
    mobile: visit ? meta(visit).mobile === true : undefined,
    category: category ? getCategoryText(category) : undefined,
    car: estimate ? carOf(estimate) : (() => {
      const done = last('car_details_completed')
      return done ? [str(meta(done).brand), str(meta(done).model)].filter(Boolean).join(' ') : undefined
    })(),
    furthest,
    estimate: estimate ? { found: meta(estimate).found === true, price: typeof meta(estimate).price === 'number' ? meta(estimate).price as number : undefined } : undefined,
    step2Fields,
    requestId: sent?.requestId,
    ended,
    lines,
  }
}
