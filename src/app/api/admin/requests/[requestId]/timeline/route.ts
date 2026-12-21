import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest } from '@/utils/adminAuth'
import { activityNames, eventsOfRequest } from '@/utils/activityEvents'
import { ensureEventLogsTable } from '@/utils/ensureEventTables'
import { withMetrics } from '@/utils/withMetrics'
import { describeEvent, type ActivityTone } from '@/lib/activity'

interface TimelineEvent {
  eventId: string
  timestamp: string
  eventName: string
  actorType: string
  actorId?: string
  actorName?: string
  source?: string
  metadata?: Record<string, unknown>
  /** The event worded (src/lib/activity.ts), when it says more than its name. */
  text?: string
  tone?: ActivityTone
}

/**
 * GET /api/admin/requests/[requestId]/timeline — every event on the request, oldest
 * first (RequestTimelineIndex), with the delivery reports of its SMS, each actor's
 * name and the event worded.
 */
async function _GET(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string }> }
) {
  try {
    const admin = await getAdminFromRequest(request)
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { requestId } = await params
    if (!requestId) {
      return NextResponse.json({ error: 'requestId is required' }, { status: 400 })
    }

    await ensureEventLogsTable()
    const rows = (await eventsOfRequest(requestId)).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    const names = await activityNames(rows)

    const events: TimelineEvent[] = rows.map((e) => {
      const said = describeEvent(e)
      const actorName = e.actorType === 'client' ? names.clients.get(e.actorId ?? '')?.name
        : e.actorType === 'garage' ? names.garages.get(e.actorId ?? '')?.name
        : e.actorType
      return {
        eventId: e.eventId,
        timestamp: e.timestamp,
        eventName: e.eventName,
        actorType: e.actorType,
        actorId: e.actorId,
        actorName,
        source: e.source,
        metadata: e.metadata,
        text: said?.text,
        tone: said?.tone,
      }
    })

    return NextResponse.json({ requestId, events })
  } catch (err) {
    console.error('[admin/requests/timeline] error:', err)
    return NextResponse.json({ error: 'Failed to load timeline' }, { status: 500 })
  }
}

export const GET = withMetrics(_GET)
