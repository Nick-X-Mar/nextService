import { NextRequest, NextResponse } from 'next/server'
import { getAdminFromRequest } from '@/utils/adminAuth'
import { activityNames, allEventsBetween } from '@/utils/activityEvents'
import { athensDateTime, athensToday } from '@/utils/athensTime'
import { ensureEventLogsTable } from '@/utils/ensureEventTables'
import { withMetrics } from '@/utils/withMetrics'
import { buildActivity } from '@/lib/activity'

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The calendar day after `day` (YYYY-MM-DD). */
function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * GET /api/admin/activity?day=YYYY-MM-DD — everything that happened on one Athens
 * day, worded: each request's and account's story, each form visitor's path, and
 * the visits that went nowhere near the form (src/lib/activity.ts).
 */
async function _GET(request: NextRequest) {
  try {
    const admin = await getAdminFromRequest(request)
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    await ensureEventLogsTable()

    const asked = request.nextUrl.searchParams.get('day')
    const day = asked && DAY.test(asked) ? asked : athensToday()
    const from = athensDateTime(day, '00:00')
    const to = athensDateTime(nextDay(day), '00:00')
    if (!from || !to) return NextResponse.json({ error: 'Invalid day' }, { status: 400 })

    // BETWEEN is inclusive: a millisecond short of the next midnight.
    const events = await allEventsBetween(from.toISOString(), new Date(to.getTime() - 1).toISOString())
    const report = buildActivity(day, events, await activityNames(events))
    return NextResponse.json(report)
  } catch (error) {
    console.error('[admin/activity] could not build the day:', error)
    return NextResponse.json({ error: 'Failed to load the activity' }, { status: 500 })
  }
}

export const GET = withMetrics(_GET)
