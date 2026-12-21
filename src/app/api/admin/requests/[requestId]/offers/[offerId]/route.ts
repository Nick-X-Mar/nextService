import { NextRequest, NextResponse } from 'next/server'
import { GetCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { logEvent } from '@/utils/eventLogger'
import { withMetrics } from '@/utils/withMetrics'
import { EventName } from '@/types/events'
import { OfferStatus } from '@/types/statuses'
import { TABLES } from '@/lib/tables'
import { updatePendingOffer } from '@/app/api/offers/offerWrites'

/**
 * The admin edits a garage's pending offer on its behalf: typically new days
 * the garage gave by phone, once the ones it offered have passed. The same
 * write as the garage's own edit (price, days and hours, benefits, duration,
 * note), so the same rules hold: only while the offer is pending and the
 * request still takes offers.
 */
async function _PUT(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string; offerId: string }> }
) {
  try {
    const { requestId, offerId } = await params
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Μη έγκυρο αίτημα' }, { status: 400 })
    }

    // The offer has to be one of this request's: the page links them that way.
    const stored = await dynamoDB.send(new GetCommand({
      TableName: TABLES.Offers,
      Key: { id: offerId },
      ProjectionExpression: 'serviceRequestId',
    }))
    if (stored.Item?.serviceRequestId !== requestId) {
      return NextResponse.json({ success: false, error: 'Η προσφορά δεν βρέθηκε' }, { status: 404 })
    }

    const result = await updatePendingOffer(offerId, body)
    if (!result.ok) return NextResponse.json(result.body, { status: result.status })

    await logEvent({
      eventName: EventName.OfferUpdated,
      actorType: 'admin',
      actorId: request.headers.get('x-admin-id') || 'admin',
      garageId: result.garageId,
      requestId,
      offerId,
      source: 'api/admin/requests/offers',
      metadata: { offerAmount: result.offerAmount, status: OfferStatus.PENDING, onBehalfOfGarage: true },
    })

    return NextResponse.json({ success: true, offer: result.offer })
  } catch (error) {
    console.error('Error updating offer as admin:', error)
    return NextResponse.json({ success: false, error: 'Δεν ήταν δυνατή η ενημέρωση της προσφοράς' }, { status: 500 })
  }
}

export const PUT = withMetrics(_PUT)
