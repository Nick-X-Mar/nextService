import { NextRequest, NextResponse } from 'next/server'
import { GetCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { getAuthFromRequest } from '@/utils/auth'
import { TABLES } from '@/lib/tables'

export const dynamic = 'force-dynamic'

/**
 * The short link an SMS carries (`/r/<requestId>/`): a request's own address,
 * `/requests/<clientId>/details/<requestId>/`, takes three SMS parts in Greek.
 *
 * The owner signed in goes to the request. Signed out, to the login page,
 * which brings them back here. Anyone else to their own home (/app/open/):
 * the link never says whose request it is.
 *
 * Locations are bare paths, as in /app/open/: on Amplify a route handler's
 * `request.url` is the server's own localhost.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string }> }
) {
  const { requestId } = await params
  const here = `/r/${encodeURIComponent(requestId)}/`
  const auth = await getAuthFromRequest(request)
  if (!auth) return to(`/login/?next=${encodeURIComponent(here)}`)

  if (auth.userType === 'client') {
    try {
      const res = await dynamoDB.send(new GetCommand({
        TableName: TABLES.ServiceRequests,
        Key: { id: requestId },
        ProjectionExpression: 'clientId',
      }))
      if (res.Item?.clientId === auth.userId) {
        return to(`/requests/${auth.userId}/details/${encodeURIComponent(requestId)}/`)
      }
    } catch (err) {
      console.error('[r] could not look up the request:', err)
    }
  }
  return to('/app/open/')
}

function to(location: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: location } })
}
