import { NextRequest, NextResponse } from 'next/server'
import { dynamoDB } from '@/utils/dynamoService'
import { GetCommand, UpdateCommand, DeleteCommand } from '@aws-sdk/lib-dynamodb'
import { ensureHotDealsTable } from '@/utils/ensureHotDealsTable'
import { withMetrics } from '@/utils/withMetrics'
import { isKnownIcon } from '@/lib/icons'
import { TABLES } from '@/lib/tables'
import { revalidateOfferPages } from '@/lib/offers'
import { notifyIndexNow } from '@/lib/indexnow'

// GET — single deal
async function _GET(
  _request: NextRequest,
  { params }: { params: Promise<{ dealId: string }> }
) {
  try {
    await ensureHotDealsTable()
    const { dealId } = await params

    const result = await dynamoDB.send(new GetCommand({
      TableName: TABLES.HotDeals,
      Key: { dealId }
    }))

    if (!result.Item) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 })
    }

    return NextResponse.json(result.Item)
  } catch (error) {
    console.error('Hot deal get error:', error)
    return NextResponse.json({ error: 'Failed to fetch deal' }, { status: 500 })
  }
}

// PUT — update deal
async function _PUT(
  request: NextRequest,
  { params }: { params: Promise<{ dealId: string }> }
) {
  try {
    await ensureHotDealsTable()
    const { dealId } = await params
    const body = await request.json()
    // Outside the downloaded icon set it would show as its word on the homepage.
    if (body.icon && !isKnownIcon(String(body.icon))) {
      return NextResponse.json({ error: `Το εικονίδιο «${body.icon}» δεν είναι στα εικονίδια του site. Διάλεξε ένα από τη λίστα.` }, { status: 400 })
    }

    const fields = [
      'title', 'subtitle', 'description', 'price', 'priceNum',
      'image', 'icon', 'details', 'duration', 'category',
      'workType', 'slug', 'popular', 'isActive', 'sortOrder'
    ]

    const updateParts: string[] = ['updatedAt = :now']
    const values: Record<string, unknown> = { ':now': new Date().toISOString() }
    const names: Record<string, string> = {}

    for (const field of fields) {
      if (body[field] !== undefined) {
        const placeholder = `:${field}`
        const nameAlias = `#${field}`
        updateParts.push(`${nameAlias} = ${placeholder}`)
        values[placeholder] = body[field]
        names[nameAlias] = field
      }
    }

    const updated = await dynamoDB.send(new UpdateCommand({
      TableName: TABLES.HotDeals,
      Key: { dealId },
      UpdateExpression: `SET ${updateParts.join(', ')}`,
      ExpressionAttributeValues: values,
      ...(Object.keys(names).length > 0 ? { ExpressionAttributeNames: names } : {}),
      ReturnValues: 'ALL_OLD'
    }))
    revalidateOfferPages()
    // A changed slug moves the page: the old address goes too.
    const oldSlug = updated.Attributes?.slug as string | undefined
    const newSlug = (body.slug as string | undefined) ?? oldSlug
    await notifyIndexNow([
      ...[oldSlug, newSlug].filter((x): x is string => !!x).map((x) => `/offer/${x}/`),
      '/',
    ])

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Hot deal update error:', error)
    return NextResponse.json({ error: 'Failed to update deal' }, { status: 500 })
  }
}

// DELETE — remove deal
async function _DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ dealId: string }> }
) {
  try {
    await ensureHotDealsTable()
    const { dealId } = await params

    const deleted = await dynamoDB.send(new DeleteCommand({
      TableName: TABLES.HotDeals,
      Key: { dealId },
      ReturnValues: 'ALL_OLD'
    }))
    revalidateOfferPages()
    const slug = deleted.Attributes?.slug as string | undefined
    await notifyIndexNow([...(slug ? [`/offer/${slug}/`] : []), '/'])

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Hot deal delete error:', error)
    return NextResponse.json({ error: 'Failed to delete deal' }, { status: 500 })
  }
}

export const GET = withMetrics(_GET)
export const PUT = withMetrics(_PUT)
export const DELETE = withMetrics(_DELETE)
