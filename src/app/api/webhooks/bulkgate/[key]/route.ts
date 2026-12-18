import { NextRequest, NextResponse } from 'next/server'
import { logEvent } from '@/utils/eventLogger'
import { flushLogs } from '@/utils/logger'
import { refreshSmsCredit } from '@/utils/smsCredit'
import { isDeliveryReportKey } from '@/utils/smsDeliveryReports'
import { EventName } from '@/types/events'
import type { SmsDelivery } from '@/types/sms'

export const dynamic = 'force-dynamic'

/** https://www.bulkgate.com/en/docs/api-administration-tokens/api-delivery-confirmations-and-incoming-sms/ */
const STATUS: Record<string, SmsDelivery> = { '1': 'delivered', '2': 'queued', '3': 'undelivered' }

/**
 * BulkGate's delivery reports: a GET per SMS (per part, for one sent in
 * parts) with `status`, `smsID` and `price` in credits. Each is an
 * `sms_delivery_reported` row that /admin/sms/ joins to the `sms_sent` one;
 * `queued` is followed by a final one. Anything else it may send here (a
 * reply, its check that the address answers) gets the 200 it waits for and
 * nothing more.
 *
 * Not in withMetrics, which would write the key in the path to the metrics
 * and the logs.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params
  if (!isDeliveryReportKey(key)) return new NextResponse(null, { status: 404 })

  const query = request.nextUrl.searchParams
  const status = STATUS[query.get('status') ?? '']
  const partId = query.get('smsID') ?? ''
  if (status && /^[\w-]{1,80}$/.test(partId)) {
    const price = Number(query.get('price'))
    await logEvent({
      eventName: EventName.SmsDeliveryReported,
      actorType: 'system',
      source: 'api/webhooks/bulkgate',
      metadata: {
        // The parts of a long SMS are its id with _1, _2…
        smsId: partId.replace(/_\d+$/, ''),
        partId,
        status,
        ...(query.get('price') && Number.isFinite(price) && price >= 0 ? { price } : {}),
      },
    })
    if (status !== 'queued') await refreshSmsCredit()
  }
  await flushLogs()
  return new NextResponse('OK')
}
