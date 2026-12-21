import { createHash } from 'crypto'
import { GetCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { collectAll } from '@/utils/pagination'
import { OfferStatus, ServiceRequestStatus } from '@/types/statuses'
import { TABLES } from '@/lib/tables'
import { invalidatePlatformExamples } from '@/app/api/price-estimation/platformExamples'
import { parseAvailabilityDates, sanitizeSlots } from '@/utils/availabilitySlots'
import { parseRepairDuration } from '@/utils/repairDuration'
import { invalidateUnread } from '@/utils/unreadCache'

/**
 * The writes every path that files or edits an offer must go through — the
 * garage's own POST/PUT /api/offers and the admin's "assign to garage" and
 * edit alike. Two copies of this is how the admin path ended up minting random
 * ids with a bare Put, skipping the one-offer-per-garage rule and the check
 * that the request still takes offers.
 */

/** Far above any real repair quote, low enough to catch a slipped finger. */
export const MAX_OFFER_AMOUNT = 50_000
/** The offer form allows any day up to two months out, weekends included — at most 62. */
export const MAX_AVAILABILITY_DATES = 70
/** The garage's note to the client: what the price includes, parts, how long it takes. */
export const MAX_OFFER_NOTES = 500

export const REQUEST_NOT_OPEN = {
  success: false,
  code: 'REQUEST_NOT_OPEN',
  error: 'Το αίτημα δεν δέχεται πλέον προσφορές — ο πελάτης το ακύρωσε ή έκλεισε ραντεβού.',
}

export const OFFER_LOCKED = {
  success: false,
  code: 'OFFER_LOCKED',
  error: 'Η προσφορά δεν μπορεί πλέον να αλλάξει — ο πελάτης έχει ήδη απαντήσει ή το αίτημα έκλεισε.',
}

// A concurrent write touched the same rows and DynamoDB cancelled this one
// without any condition failing — nothing is wrong, it just has to be resent.
export const WRITE_CONFLICT = {
  success: false,
  code: 'WRITE_CONFLICT',
  error: 'Η προσφορά άλλαξε την ίδια στιγμή από αλλού. Δοκίμασε ξανά.',
}

/** Euros, rounded to the cent, or null when it is not a sane quote. */
export function parseOfferAmount(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  if (raw <= 0 || raw > MAX_OFFER_AMOUNT) return null
  return Math.round(raw * 100) / 100
}

/** The note, trimmed ('' for none), or null when it is not text or too long. */
export function parseNotes(raw: unknown): string | null {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') return null
  const text = raw.trim()
  return text.length <= MAX_OFFER_NOTES ? text : null
}

const MAX_BENEFITS = 20
const MAX_BENEFIT_LENGTH = 200

/** The benefits of an offer, trimmed and without doubles, or null when they are not a list of texts. */
export function parseBenefits(raw: unknown): string[] | null {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') return null
    const text = item.trim()
    if (text && text.length <= MAX_BENEFIT_LENGTH && !out.includes(text)) out.push(text)
  }
  return out.slice(0, MAX_BENEFITS)
}

/**
 * One garage, one offer per request — the id is derived from the pair, so the
 * `attribute_not_exists(id)` on the put is what enforces it, even for two
 * submits racing each other.
 */
export function offerIdFor(serviceRequestId: string, garageId: string): string {
  const digest = createHash('sha256').update(`${serviceRequestId}\n${garageId}`).digest('hex')
  return `offer_${digest.slice(0, 32)}`
}

/**
 * Offers created before ids were deterministic carry a random id, so the put
 * condition cannot see them. Those rows are old enough for the index to have
 * caught up, which is why a query is good enough for them.
 */
async function findLegacyOffer(serviceRequestId: string, garageId: string) {
  const offers = await collectAll<Record<string, unknown>>(
    (startKey) =>
      dynamoDB.send(new QueryCommand({
        TableName: TABLES.Offers,
        IndexName: 'ServiceRequestOffersIndex',
        KeyConditionExpression: 'serviceRequestId = :serviceRequestId',
        FilterExpression: 'garageId = :garageId',
        ExpressionAttributeValues: { ':serviceRequestId': serviceRequestId, ':garageId': garageId },
        ExclusiveStartKey: startKey,
      })),
    `offers by ${garageId} on ${serviceRequestId}`
  )
  return offers[0]
}

/**
 * Which item of a transaction failed its condition, or null when none did (a
 * conflict with a concurrent write) or DynamoDB did not say — the caller then
 * re-reads to find out.
 */
export function failedTransactItem(error: unknown): number | null {
  if (!(error instanceof Error) || error.name !== 'TransactionCanceledException') return null
  const reasons = (error as Error & { CancellationReasons?: { Code?: string }[] }).CancellationReasons
  const index = reasons?.findIndex((r) => r?.Code === 'ConditionalCheckFailed') ?? -1
  return index >= 0 ? index : null
}

export function isTransactionCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'TransactionCanceledException'
}

export async function isRequestOpen(serviceRequestId: string): Promise<boolean> {
  const res = await dynamoDB.send(new GetCommand({
    TableName: TABLES.ServiceRequests,
    Key: { id: serviceRequestId },
    ProjectionExpression: '#status',
    ExpressionAttributeNames: { '#status': 'status' },
    ConsistentRead: true,
  }))
  return res.Item?.status === ServiceRequestStatus.PENDING
}

/** The ConditionCheck that ties an offer write to the request still taking offers. */
export function requestStillOpen(serviceRequestId: string) {
  return {
    ConditionCheck: {
      TableName: TABLES.ServiceRequests,
      Key: { id: serviceRequestId },
      ConditionExpression: '#status = :open',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':open': ServiceRequestStatus.PENDING },
    },
  }
}

export type NewOfferOutcome =
  | { ok: true }
  | { ok: false; code: 'OFFER_EXISTS'; offerId: string }
  | { ok: false; code: 'REQUEST_NOT_OPEN' }
  | { ok: false; code: 'WRITE_CONFLICT' }

/**
 * Writes a new offer, built with `offerIdFor`, only while its request still
 * takes offers and only if this garage has none on it yet.
 */
export async function putNewOffer(
  offer: Record<string, unknown> & { id: string; serviceRequestId: string; garageId: string }
): Promise<NewOfferOutcome> {
  const legacy = await findLegacyOffer(offer.serviceRequestId, offer.garageId)
  if (legacy) return { ok: false, code: 'OFFER_EXISTS', offerId: legacy.id as string }

  // The caller's read of the request is only a fast path: the client may book
  // another garage or cancel between that read and this write, so the write
  // itself carries the condition.
  try {
    await dynamoDB.send(new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: TABLES.Offers, Item: offer, ConditionExpression: 'attribute_not_exists(id)' } },
        requestStillOpen(offer.serviceRequestId),
      ],
    }))
  } catch (error) {
    if (!isTransactionCancelled(error)) throw error
    const failed = failedTransactItem(error)
    if (failed === 0) return { ok: false, code: 'OFFER_EXISTS', offerId: offer.id }
    if (failed === 1) return { ok: false, code: 'REQUEST_NOT_OPEN' }

    const [stored, open] = await Promise.all([
      dynamoDB.send(new GetCommand({ TableName: TABLES.Offers, Key: { id: offer.id }, ConsistentRead: true })),
      isRequestOpen(offer.serviceRequestId),
    ])
    if (stored.Item) return { ok: false, code: 'OFFER_EXISTS', offerId: offer.id }
    if (!open) return { ok: false, code: 'REQUEST_NOT_OPEN' }
    return { ok: false, code: 'WRITE_CONFLICT' }
  }

  invalidatePlatformExamples()
  await closeIfRequestMovedOn(offer.id, offer.serviceRequestId)
  return { ok: true }
}

/**
 * The offer committed while the request was open, but an acceptance or a
 * cancel may have committed right after it — and those find the offers to close
 * through ServiceRequestOffersIndex, which can lag a write by a moment and so
 * miss this one. Re-reading the request consistently closes most of that window
 * from this side; the garage screens also treat any offer on a request that is
 * no longer pending as closed, whatever its own status says.
 */
async function closeIfRequestMovedOn(offerId: string, serviceRequestId: string): Promise<void> {
  try {
    if (await isRequestOpen(serviceRequestId)) return
    await rejectPendingOffer(offerId, new Date().toISOString())
  } catch (err) {
    console.error(`[offers] could not re-check request ${serviceRequestId} after offer ${offerId}:`, err)
  }
}

/**
 * Closes one offer that lost — to another garage's acceptance or to the request
 * being cancelled. Conditional on it still being pending, so an offer the garage
 * already withdrew, or the accepted one, is never overwritten. Resolves to
 * whether it was this call that closed it.
 */
export async function rejectPendingOffer(offerId: string, updatedAt: string): Promise<boolean> {
  try {
    await dynamoDB.send(new UpdateCommand({
      TableName: TABLES.Offers,
      Key: { id: offerId },
      UpdateExpression: 'SET #status = :rejected, updatedAt = :updatedAt',
      ConditionExpression: '#status = :pending',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: {
        ':rejected': OfferStatus.REJECTED,
        ':pending': OfferStatus.PENDING,
        ':updatedAt': updatedAt,
      },
    }))
    return true
  } catch (err) {
    if (err instanceof ConditionalCheckFailedException) return false
    throw err
  }
}

/**
 * Closes every pending offer on a request that just stopped taking them, except
 * `keepOfferId` (the one an acceptance booked). Returns the offers it closed.
 */
export async function rejectPendingOffersOn(
  serviceRequestId: string,
  updatedAt: string,
  keepOfferId?: string
): Promise<Record<string, unknown>[]> {
  const offers = await collectAll<Record<string, unknown>>(
    (startKey) =>
      dynamoDB.send(new QueryCommand({
        TableName: TABLES.Offers,
        IndexName: 'ServiceRequestOffersIndex',
        KeyConditionExpression: 'serviceRequestId = :serviceRequestId',
        ExpressionAttributeValues: { ':serviceRequestId': serviceRequestId },
        ExclusiveStartKey: startKey,
      })),
    `offers for request ${serviceRequestId}`
  )
  const candidates = offers.filter(
    (offer) => offer.id !== keepOfferId && offer.status === OfferStatus.PENDING
  )
  const outcomes = await Promise.allSettled(
    candidates.map((offer) => rejectPendingOffer(offer.id as string, updatedAt))
  )
  return candidates.filter((offer, i) => {
    const outcome = outcomes[i]
    if (outcome.status === 'fulfilled') return outcome.value
    console.error(`[offers] failed to reject offer ${offer.id}:`, outcome.reason)
    return false
  })
}

export type OfferEditOutcome =
  | { ok: true; offer: Record<string, unknown>; serviceRequestId: string; garageId: string; offerAmount: number }
  | { ok: false; status: 400 | 403 | 404 | 409; body: Record<string, unknown> }

const editRefused = (status: 400 | 403 | 404 | 409, body: Record<string, unknown>): OfferEditOutcome =>
  ({ ok: false, status, body })
const invalid = (error: string) => editRefused(400, { success: false, error })

/**
 * Edits an offer that is still pending, on a request that still takes offers:
 * the garage's own PUT /api/offers, and the admin's edit on its behalf (a
 * garage that gave new days by phone). `garageId` is the garage editing its
 * own offer; the admin passes none.
 *
 * The price is always sent; anything else the body leaves out keeps its stored
 * value. Defaulting an omitted field to empty is how a price-only edit used to
 * wipe the hours. `status` is deliberately not read: only the client's
 * acceptance (or a competitor's) moves an offer out of pending, and taking it
 * from here is what let an edit flip an accepted offer back to pending.
 */
export async function updatePendingOffer(
  offerId: string,
  body: Record<string, unknown>,
  garageId?: string
): Promise<OfferEditOutcome> {
  const offerAmount = parseOfferAmount(body.offerAmount)
  if (offerAmount === null) {
    return invalid(`Το ποσό της προσφοράς πρέπει να είναι θετικό και έως ${MAX_OFFER_AMOUNT.toLocaleString('el-GR')} €`)
  }

  const existing = (await dynamoDB.send(new GetCommand({ TableName: TABLES.Offers, Key: { id: offerId } }))).Item
  if (!existing) return editRefused(404, { success: false, error: 'Η προσφορά δεν βρέθηκε' })
  if (garageId && existing.garageId !== garageId) {
    return editRefused(403, { success: false, error: 'Δεν έχεις πρόσβαση σε αυτόν τον πόρο' })
  }
  if (existing.status !== OfferStatus.PENDING) return editRefused(409, OFFER_LOCKED)

  let availabilityDates = (existing.availabilityDates as string[] | undefined) ?? []
  if (body.availabilityDates !== undefined) {
    const parsed = parseAvailabilityDates(body.availabilityDates, MAX_AVAILABILITY_DATES)
    if ('error' in parsed) return invalid(parsed.error)
    availabilityDates = parsed.dates
  }
  const availabilitySlots = sanitizeSlots(
    body.availabilitySlots !== undefined ? body.availabilitySlots : existing.availabilitySlots,
    availabilityDates
  )
  let benefits = (existing.benefits as string[] | undefined) ?? []
  if (body.benefits !== undefined) {
    const parsed = parseBenefits(body.benefits)
    if (parsed === null) return invalid('Μη έγκυρες παροχές')
    benefits = parsed
  }
  let notes = typeof existing.notes === 'string' ? existing.notes : ''
  if (body.notes !== undefined) {
    const parsed = parseNotes(body.notes)
    if (parsed === null) return invalid(`Η σημείωση μπορεί να έχει έως ${MAX_OFFER_NOTES} χαρακτήρες`)
    notes = parsed
  }
  let repairDuration = parseRepairDuration(existing.repairDuration) ?? null
  if (body.repairDuration !== undefined) {
    const parsed = parseRepairDuration(body.repairDuration)
    if (parsed === undefined) return invalid('Μη έγκυρη διάρκεια επισκευής')
    repairDuration = parsed
  }

  const serviceRequestId = existing.serviceRequestId as string
  const ownerId = existing.garageId as string
  const updatedAt = new Date().toISOString()

  try {
    await dynamoDB.send(new TransactWriteCommand({
      TransactItems: [
        {
          Update: {
            TableName: TABLES.Offers,
            Key: { id: offerId },
            UpdateExpression: 'SET offerAmount = :offerAmount, benefits = :benefits, notes = :notes, repairDuration = :repairDuration, availabilityDates = :availabilityDates, availabilitySlots = :availabilitySlots, updatedAt = :updatedAt',
            // The read above is a fast path; this is what holds when the
            // client accepts in the same instant.
            ConditionExpression: '#status = :pending AND garageId = :garageId',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':offerAmount': offerAmount,
              ':benefits': benefits,
              ':notes': notes,
              ':repairDuration': repairDuration,
              ':availabilityDates': availabilityDates,
              ':availabilitySlots': availabilitySlots,
              ':updatedAt': updatedAt,
              ':pending': OfferStatus.PENDING,
              ':garageId': ownerId,
            },
          },
        },
        requestStillOpen(serviceRequestId),
      ],
    }))
  } catch (error) {
    if (!isTransactionCancelled(error)) throw error
    const failed = failedTransactItem(error)
    if (failed === 0) return editRefused(409, OFFER_LOCKED)
    if (failed === 1) return editRefused(409, REQUEST_NOT_OPEN)

    const [stored, open] = await Promise.all([
      dynamoDB.send(new GetCommand({ TableName: TABLES.Offers, Key: { id: offerId }, ConsistentRead: true })),
      isRequestOpen(serviceRequestId),
    ])
    if (stored.Item?.status !== OfferStatus.PENDING || stored.Item?.garageId !== ownerId) return editRefused(409, OFFER_LOCKED)
    if (!open) return editRefused(409, REQUEST_NOT_OPEN)
    return editRefused(409, WRITE_CONFLICT)
  }

  // A changed price or new dates are news to the client; the garage's own
  // counts read the same row. The new price is also a past job for the estimate.
  invalidateUnread('garage', ownerId)
  invalidatePlatformExamples()
  await invalidateRequestOwner(serviceRequestId)

  return {
    ok: true,
    serviceRequestId,
    garageId: ownerId,
    offerAmount,
    offer: { ...existing, offerAmount, benefits, notes, repairDuration, availabilityDates, availabilitySlots, updatedAt },
  }
}

/** Drops the cached alert summary of the client who owns a request. */
async function invalidateRequestOwner(serviceRequestId: string): Promise<void> {
  try {
    const res = await dynamoDB.send(new GetCommand({
      TableName: TABLES.ServiceRequests,
      Key: { id: serviceRequestId },
      ProjectionExpression: 'clientId',
    }))
    if (typeof res.Item?.clientId === 'string') invalidateUnread('client', res.Item.clientId)
  } catch (err) {
    // Only a badge that lags by the cache TTL — never worth failing the edit.
    console.error('[offers] could not resolve the client to invalidate:', err)
  }
}
