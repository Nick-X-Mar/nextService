import { GetCommand } from '@aws-sdk/lib-dynamodb'
import { dynamoDB } from '@/utils/dynamoService'
import { TABLES } from '@/lib/tables'

/**
 * A garage's number that is no mobile, when it is the one already on file: a
 * landline from before a mobile was asked for (it gets no SMS) must not keep
 * the rest of its details from being saved. Null for any other.
 */
export async function unchangedMobile(garageId: string, sent: unknown): Promise<string | null> {
  if (typeof sent !== 'string') return null
  const res = await dynamoDB.send(new GetCommand({
    TableName: TABLES.Garages,
    Key: { id: garageId },
    ProjectionExpression: 'mobile',
  }))
  const stored = res.Item?.mobile
  return typeof stored === 'string' && stored.replace(/\s/g, '') === sent.replace(/\s/g, '') ? stored : null
}
