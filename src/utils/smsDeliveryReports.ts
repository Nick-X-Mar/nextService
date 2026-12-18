import { hkdfSync, timingSafeEqual } from 'crypto'
import { SITE_URL } from '@/lib/site-url'

/**
 * The address BulkGate calls to say whether an SMS arrived. It signs nothing,
 * so the address itself holds a key only the admin page shows: without it
 * anyone could report deliveries. Derived from JWT_SECRET like the push keys
 * (pushService.ts), so there is no other secret to keep; rotating JWT_SECRET
 * changes it, and the new address has to be pasted into BulkGate again.
 */
function deliveryReportKey(): string | null {
  const secret = process.env.JWT_SECRET
  if (!secret) return null
  return Buffer.from(hkdfSync('sha256', secret, 'nextservice', 'bulkgate-delivery-reports', 20)).toString('hex')
}

export function deliveryReportUrl(): string | null {
  const key = deliveryReportKey()
  return key ? `${SITE_URL}/api/webhooks/bulkgate/${key}/` : null
}

export function isDeliveryReportKey(candidate: string): boolean {
  const key = deliveryReportKey()
  if (!key || candidate.length !== key.length) return false
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(key))
}
