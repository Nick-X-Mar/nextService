import { NextRequest, NextResponse } from 'next/server'
import { GetCommand } from '@aws-sdk/lib-dynamodb'
import { getAuthFromRequest, setAuthCookie, signToken } from '@/utils/auth'
import { dynamoDB } from '@/utils/dynamoService'
import { logEvent } from '@/utils/eventLogger'
import { flushLogs } from '@/utils/logger'
import { createRateLimiter } from '@/utils/rateLimit'
import { readSmsLink, type SmsLink } from '@/utils/smsLinks'
import { TABLES } from '@/lib/tables'
import { EventName } from '@/types/events'

export const dynamic = 'force-dynamic'

/** Codes that open nothing, per address and hour. */
const mayMiss = createRateLimiter('sms-link-miss', 20)

/**
 * The link an SMS carries, `/r/<code>/` (src/utils/smsLinks.ts).
 *
 * Whoever it was sent to and is signed in goes where it leads. A client who is
 * not is signed in by it, for a week after it was sent; a garage, and a client
 * after that week, goes through the login page, which brings them back here.
 * Anyone signed in as someone else keeps their session and goes home: the link
 * never says whose request it is.
 *
 * Locations are bare paths, as in /app/open/: on Amplify a route handler's
 * `request.url` is the server's own localhost. Not in withMetrics, which would
 * write the code to the metrics and the logs.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params
  const auth = await getAuthFromRequest(request)
  const home = () => to(auth ? '/app/open/' : '/login/')

  let response: NextResponse
  try {
    const link = await readSmsLink(token)
    if (!link) {
      const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
      response = mayMiss(address) ? home() : new NextResponse(null, { status: 429 })
    } else if (auth) {
      response = auth.userType === link.userType && auth.userId === link.userId ? to(link.path) : home()
    } else if (link.signsInUntil && link.signsInUntil > new Date().toISOString() && await stillTheirs(link)) {
      response = to(link.path)
      setAuthCookie(response, await signToken({ userId: link.userId, userType: 'client' }))
      await logEvent({
        eventName: EventName.ClientLogin,
        actorType: 'client',
        actorId: link.userId,
        clientId: link.userId,
        requestId: link.requestId,
        source: 'sms-link',
      })
    } else {
      response = to(`/login/?next=${encodeURIComponent(`/r/${token}/`)}`)
    }
  } catch (err) {
    console.error('[r] could not open an SMS link:', err)
    response = home()
  }
  await flushLogs()
  return response
}

/** The account is open and the request is still its own (a guest's moves when their account is merged). */
async function stillTheirs(link: SmsLink): Promise<boolean> {
  const [client, request] = await Promise.all([
    dynamoDB.send(new GetCommand({ TableName: TABLES.Clients, Key: { id: link.userId } })),
    dynamoDB.send(new GetCommand({ TableName: TABLES.ServiceRequests, Key: { id: link.requestId }, ProjectionExpression: 'clientId' })),
  ])
  const row = client.Item
  return !!row && row.isActive !== false && !row.anonymizedAt && !row.mergedInto
    && request.Item?.clientId === link.userId
}

function to(location: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: location } })
}
