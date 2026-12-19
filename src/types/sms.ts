import type { SmsCredit } from '@/lib/sms-credit'

/** What BulkGate reports of an SMS: its codes 1, 2 and 3. */
export type SmsDelivery = 'delivered' | 'queued' | 'undelivered'

/**
 * An SMS as /admin/sms/ shows it. `sent` is one BulkGate took and has not
 * reported on yet; `skipped` was never meant to go (a test stage, no mobile).
 */
export type SmsStatus = 'sent' | SmsDelivery | 'failed' | 'skipped'

export interface AdminSmsRow {
  id: string
  at: string
  kind: string
  status: SmsStatus
  /** Why it was skipped, or BulkGate's error. */
  reason: string | null
  requestId: string | null
  to: { type: 'client' | 'garage'; id: string; name: string; phone: string } | null
  /** Credits: BulkGate's price once reported, until then one per part. */
  credits: number | null
}

export interface AdminSmsReport {
  credit: SmsCredit | null
  items: AdminSmsRow[]
  totals: { sent: number; delivered: number; notDelivered: number; skipped: number; credits: number; eur: number }
  deliveryReports: { url: string | null; lastAt: string | null }
}
