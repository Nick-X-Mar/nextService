import { QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { log } from '@/utils/logger'
import { sendSms } from '@/utils/smsService'
import { firstOfferSmsText } from '@/utils/smsText'
import { TABLES } from '@/lib/tables'

/**
 * The client hears of the first offer on a request by SMS as well, once;
 * later offers reach them by email, push and the request page only.
 *
 * Once, whoever wins: the request is stamped `firstOfferSmsAt` with a
 * conditional write, so two garages quoting at the same moment send one SMS
 * between them. A request that already had an offer before this one (it got
 * it before SMS existed) is left alone.
 *
 * Never throws; await it.
 */
export async function textClientAboutFirstOffer(args: {
  requestId: string
  offerId: string
  clientId: string | undefined
  garageId: string
  /** The client's mobile, E.164. */
  phone: string | undefined
}): Promise<void> {
  try {
    if (!args.clientId) return
    if (await hadEarlierOffer(args.requestId, args.offerId)) return
    if (!(await claim(args.requestId))) return
    await sendSms({
      to: args.phone,
      text: firstOfferSmsText(args.requestId),
      kind: 'first_offer',
      idempotencyKey: `first-offer-${args.requestId}`,
      clientId: args.clientId,
      garageId: args.garageId,
      requestId: args.requestId,
    })
  } catch (error) {
    log.error('The first-offer SMS failed', { requestId: args.requestId, error })
  }
}

/**
 * Whether another offer was already on the request. The index is read
 * eventually: an offer written this very moment may not show, which the
 * conditional stamp covers; one from before SMS existed always does. Two
 * offers at once that do see each other both stand down: rare, and the
 * email and push still go.
 */
async function hadEarlierOffer(requestId: string, offerId: string): Promise<boolean> {
  const res = await dynamoDB.send(new QueryCommand({
    TableName: TABLES.Offers,
    IndexName: 'ServiceRequestOffersIndex',
    KeyConditionExpression: 'serviceRequestId = :r',
    ExpressionAttributeValues: { ':r': requestId },
    ProjectionExpression: 'id',
  }))
  return (res.Items ?? []).some((item) => item.id !== offerId)
}

async function claim(requestId: string): Promise<boolean> {
  try {
    await dynamoDB.send(new UpdateCommand({
      TableName: TABLES.ServiceRequests,
      Key: { id: requestId },
      UpdateExpression: 'SET firstOfferSmsAt = :now',
      ConditionExpression: 'attribute_exists(id) AND attribute_not_exists(firstOfferSmsAt)',
      ExpressionAttributeValues: { ':now': new Date().toISOString() },
    }))
    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false
    throw error
  }
}
