import { NextRequest, NextResponse } from 'next/server'
import { QueryCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { getAuthFromRequest } from '@/utils/auth'
import { collectAll } from '@/utils/pagination'
import { requestIdPrefix } from '@/lib/request-link'
import { TABLES } from '@/lib/tables'

export const dynamic = 'force-dynamic'

/**
 * The short link an SMS carries: `/r/` and the start of the request's id
 * (src/lib/request-link.ts), so that the whole message fits in one SMS. A
 * whole id works too.
 *
 * The owner signed in goes to the request, looked up among their own ones
 * only. Signed out, to the login page, which brings them back here. Anyone
 * else to their own home (/app/open/): the link never says whose request it is.
 *
 * Locations are bare paths, as in /app/open/: on Amplify a route handler's
 * `request.url` is the server's own localhost.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ requestId: string }> }
) {
  const { requestId: code } = await params
  const auth = await getAuthFromRequest(request)
  if (!auth) return to(`/login/?next=${encodeURIComponent(`/r/${encodeURIComponent(code)}/`)}`)

  const prefix = requestIdPrefix(code)
  if (auth.userType === 'client' && prefix) {
    try {
      const requestId = await ownRequest(auth.userId, prefix)
      if (requestId) return to(`/requests/${auth.userId}/details/${encodeURIComponent(requestId)}/`)
    } catch (err) {
      console.error('[r] could not look up the request:', err)
    }
  }
  return to('/app/open/')
}

async function ownRequest(clientId: string, prefix: string): Promise<string | undefined> {
  const rows = await collectAll<{ id: string }>(
    async (startKey) => {
      const res = await dynamoDB.send(new QueryCommand({
        TableName: TABLES.ServiceRequests,
        IndexName: 'ClientRequestsIndex',
        KeyConditionExpression: 'clientId = :c',
        FilterExpression: 'begins_with(id, :prefix)',
        ExpressionAttributeValues: { ':c': clientId, ':prefix': prefix },
        ProjectionExpression: 'id',
        ExclusiveStartKey: startKey,
      }))
      return { Items: res.Items as { id: string }[] | undefined, LastEvaluatedKey: res.LastEvaluatedKey }
    },
    `requests of ${clientId} starting with a link's code`
  )
  return rows[0]?.id
}

function to(location: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: location } })
}
