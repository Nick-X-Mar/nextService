import { NextRequest, NextResponse } from 'next/server'
import { withMetrics } from '@/utils/withMetrics'
import { logEvent } from '@/utils/eventLogger'
import { getAuth } from '@/utils/requireAuth'
import { visitorKey } from '@/utils/visitorKey'
import { EventName } from '@/types/events'
import { estimateFor, type EstimateInput, type Estimation } from './estimate'

async function _POST(request: NextRequest) {
  try {
    // An unreadable body — empty, malformed, or cut off when the form's request
    // is aborted mid-navigation — is the caller's problem, not a 500 that lands
    // in the admin error log.
    const body = (await request.json().catch(() => null)) as EstimateInput | null

    if (!body || typeof body !== 'object' || !body.category || !body.brand) {
      return NextResponse.json(
        { error: 'Missing required fields for price estimation' },
        { status: 400 }
      )
    }

    // We have never quoted this exact car — no history for the category at all (ΚΤΕΟ,
    // ελαστικά), or none close enough to be honest about. Say nothing rather than
    // extrapolate; the client hides the estimate card when estimation is null.
    const estimation = await estimateFor(body)
    await logEstimate(request, body, estimation)
    return NextResponse.json({ success: true, estimation })
  } catch (error) {
    console.error('Price estimation error:', error)
    return NextResponse.json(
      { error: 'Failed to estimate price' },
      { status: 500 }
    )
  }
}

/** Free text from the form, kept short; numbers only when they are numbers. */
const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 40) : undefined)
const number = (value: unknown) => {
  const n = Number(value)
  return value !== '' && value !== null && value !== undefined && Number.isFinite(n) ? n : undefined
}

/**
 * What the visitor was shown, so a funnel that loses people on step 2 can be read
 * against it: the car as typed (never its plate or VIN, which this route never gets)
 * and the answer. Grouped with the form's steps by the same daily visitor key.
 */
function logEstimate(request: NextRequest, body: EstimateInput, estimation: Estimation | null): Promise<void> {
  const auth = getAuth(request)
  const clientId = auth?.userType === 'client' ? auth.userId : undefined
  return logEvent({
    eventName: EventName.PriceEstimated,
    actorType: 'client',
    actorId: clientId,
    clientId,
    visitId: visitorKey(request),
    source: 'api/price-estimation',
    metadata: {
      category: text(body.category),
      brand: text(body.brand),
      model: text(body.model),
      year: number(body.modelYear),
      cc: number(body.engineCC),
      fuel: text(body.fuelType),
      turbo: body.isTurbo === true || undefined,
      x4: body.is4x4 === true || undefined,
      found: !!estimation,
      price: estimation?.estimatedCost,
      pastJobs: estimation?.basedOnPastJobs,
    },
  })
}

export const POST = withMetrics(_POST)
