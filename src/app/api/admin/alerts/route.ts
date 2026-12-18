import { NextRequest, NextResponse } from 'next/server'
import { dynamoDB } from '@/utils/dynamoService'
import { QueryCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { getAdminFromRequest } from '@/utils/adminAuth'
import { withMetrics } from '@/utils/withMetrics'
import { createTtlCache } from '@/utils/ttlCache'
import { ensurePaymentsTable } from '@/utils/ensurePaymentTables'
import { ensureGarageSettlementsTable } from '@/utils/ensureLedgerTables'
import { smsCredit } from '@/utils/smsCredit'
import type { SmsCredit } from '@/lib/sms-credit'
import { TABLES } from '@/lib/tables'

/**
 * What needs an admin's attention right now.
 *
 * These numbers already existed — they were just invisible until someone
 * thought to open the right page and look. Surfacing them in the shell is the
 * difference between noticing a stuck approval in an hour and in a week.
 *
 * Counting means scanning: none of these have an index that answers "how many
 * are in state X", and adding three GSIs for an admin banner is not worth the
 * write cost. The cache keeps the scans to one set per minute per container.
 */

interface AdminAlerts {
  pendingGarages: number
  failedPayments: number
  openErrorGroups: number
  /** Payments garages declared that nobody has checked against the bank. */
  declaredSettlements: number
  /** What is left for SMS, while it is running low; null otherwise. */
  smsCredit: SmsCredit | null
}

const cache = createTtlCache<AdminAlerts>(60_000)

async function compute(): Promise<AdminAlerts> {
  const paymentsTable = TABLES.Payments
  const errorsTable = TABLES.ErrorResolutions

  const [garages, payments, errors, settlements, credit] = await Promise.all([
    dynamoDB.send(new ScanCommand({
      TableName: TABLES.Garages,
      FilterExpression: 'attribute_not_exists(isActive) OR isActive = :false',
      ExpressionAttributeValues: { ':false': false },
      Select: 'COUNT',
    })).catch(() => ({ Count: 0 })),

    ensurePaymentsTable()
      .then(() => dynamoDB.send(new ScanCommand({
        TableName: paymentsTable,
        FilterExpression: '#s = :failed',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':failed': 'failed' },
        Select: 'COUNT',
      })))
      .catch(() => ({ Count: 0 })),

    dynamoDB.send(new ScanCommand({
      TableName: errorsTable,
      FilterExpression: '#s = :open',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':open': 'open' },
      Select: 'COUNT',
    })).catch(() => ({ Count: 0 })),

    ensureGarageSettlementsTable()
      .then(() => dynamoDB.send(new QueryCommand({
        TableName: TABLES.GarageSettlements,
        IndexName: 'StatusIndex',
        KeyConditionExpression: '#s = :declared',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':declared': 'declared' },
        Select: 'COUNT',
      })))
      .catch(() => ({ Count: 0 })),

    smsCredit(),
  ])

  return {
    pendingGarages: garages.Count ?? 0,
    failedPayments: payments.Count ?? 0,
    openErrorGroups: errors.Count ?? 0,
    declaredSettlements: settlements.Count ?? 0,
    smsCredit: credit && credit.level !== 'ok' ? credit : null,
  }
}

async function _GET(request: NextRequest) {
  try {
    const admin = await getAdminFromRequest(request)
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const alerts = await cache.getOrCompute('admin', compute)
    return NextResponse.json({ success: true, ...alerts })
  } catch (error) {
    console.error('Error computing admin alerts:', error)
    return NextResponse.json({ error: 'Error computing admin alerts' }, { status: 500 })
  }
}

export const GET = withMetrics(_GET)
