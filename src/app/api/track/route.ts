import { NextRequest, NextResponse } from 'next/server'
import { GetCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { logEvent } from '@/utils/eventLogger'
import { TABLES } from '@/lib/tables'
import { EventName } from '@/types/events'
import type { EventNameValue } from '@/types/events'
import { getAuth } from '@/utils/requireAuth'
import { createRateLimiter } from '@/utils/rateLimit'
import { withMetrics } from '@/utils/withMetrics'
import { visitorKey } from '@/utils/visitorKey'

// Events allowed from client-side (whitelist to prevent abuse)
const ALLOWED_EVENTS = new Set<EventNameValue>([
  EventName.VisitStarted,
  EventName.CategorySelected,
  EventName.CarDetailsStarted,
  EventName.CarDetailsCompleted,
  EventName.CarSpecsStarted,
  EventName.FormFieldFilled,
  EventName.FormStepLeft,
  EventName.BookingStarted,
  EventName.BookingSheetClosed,
  EventName.PaymentAbandoned,
])

/** Steps of the booking, sent from a request's page: they need its owner signed in. */
const BOOKING_EVENTS = new Set<EventNameValue>([EventName.BookingStarted, EventName.BookingSheetClosed])
const BOOKING_OUTCOMES = new Set(['sheet', 'no_day', 'payment'])
const ID = /^[a-z0-9_-]{1,80}$/i

const FORM_STEPS = new Set(['car_details', 'car_specs'])
const SHORT_TOKEN = /^[a-z0-9_-]{1,40}$/i

function isFieldEvent(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object') return false
  const { step, field, category, ...rest } = metadata as Record<string, unknown>
  return (
    Object.keys(rest).length === 0 &&
    typeof step === 'string' && FORM_STEPS.has(step) &&
    typeof field === 'string' && SHORT_TOKEN.test(field) &&
    typeof category === 'string' && (category === '' || SHORT_TOKEN.test(category))
  )
}

/** { step, category, seconds, how, to? } and nothing else (see useStepExitTracking). */
function isStepLeftEvent(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object') return false
  const { step, category, seconds, how, to, ...rest } = metadata as Record<string, unknown>
  return (
    Object.keys(rest).length === 0 &&
    typeof step === 'string' && FORM_STEPS.has(step) &&
    typeof category === 'string' && (category === '' || SHORT_TOKEN.test(category)) &&
    typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 0 && seconds <= 86400 &&
    (how === 'navigated' || how === 'closed') &&
    (to === undefined || (typeof to === 'string' && /^\/[a-z0-9/_-]{0,80}$/i.test(to)))
  )
}

/**
 * A booking step names its request and offer, and goes on that request's timeline,
 * so it is taken only from the request's own client.
 */
async function bookingIds(metadata: unknown, clientId: string | undefined) {
  if (!clientId || !metadata || typeof metadata !== 'object') return null
  const { requestId, offerId, outcome, ...rest } = metadata as Record<string, unknown>
  if (Object.keys(rest).length > 0) return null
  if (typeof requestId !== 'string' || !ID.test(requestId) || typeof offerId !== 'string' || !ID.test(offerId)) return null
  if (outcome !== undefined && (typeof outcome !== 'string' || !BOOKING_OUTCOMES.has(outcome))) return null
  const owner = (await dynamoDB.send(new GetCommand({
    TableName: TABLES.ServiceRequests,
    Key: { id: requestId },
    ProjectionExpression: 'clientId',
  }))).Item?.clientId
  return owner === clientId ? { requestId, offerId, outcome: outcome as string | undefined } : null
}

// 60 events per minute per IP: a filled form sends a dozen per-field events on
// top of its steps.
const checkTrackRate = createRateLimiter('track', 60, 60000)

async function _POST(request: NextRequest) {
  try {
    const ip = request.headers.get('x-forwarded-for') || 'unknown'
    if (!checkTrackRate(ip)) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
    }

    const body = await request.json()
    const { eventName, metadata } = body

    if (!eventName || !ALLOWED_EVENTS.has(eventName)) {
      return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
    }
    // A per-field event carries exactly its step, field and category, so the
    // funnel's table can't be filled with whatever a caller makes up.
    if (eventName === EventName.FormFieldFilled && !isFieldEvent(metadata)) {
      return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
    }
    if (eventName === EventName.FormStepLeft && !isStepLeftEvent(metadata)) {
      return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
    }

    // Use authenticated clientId from JWT when available, ignore body.clientId
    const auth = getAuth(request)
    const clientId = auth?.userType === 'client' ? auth.userId : undefined

    if (BOOKING_EVENTS.has(eventName)) {
      const ids = await bookingIds(metadata, clientId)
      if (!ids) return NextResponse.json({ error: 'Invalid event' }, { status: 400 })
      await logEvent({
        eventName,
        actorType: 'client',
        actorId: clientId,
        clientId,
        requestId: ids.requestId,
        offerId: ids.offerId,
        visitId: visitorKey(request),
        metadata: ids.outcome ? { outcome: ids.outcome } : undefined,
        source: 'client-side',
      })
      return NextResponse.json({ ok: true })
    }

    await logEvent({
      eventName,
      actorType: 'client',
      actorId: clientId,
      clientId,
      visitId: visitorKey(request),
      metadata: metadata || undefined,
      source: 'client-side',
    })

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
}

export const POST = withMetrics(_POST)
