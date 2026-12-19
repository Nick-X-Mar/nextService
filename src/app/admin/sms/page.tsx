'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components'
import Icon from '@/components/ui/Icon'
import { useToast } from '@/hooks/useToast'
import { SMS_CREDIT_CRITICAL_EUR, SMS_CREDIT_LOW_EUR, type SmsCredit, type SmsCreditLevel } from '@/lib/sms-credit'
import type { AdminSmsReport, AdminSmsRow, SmsStatus } from '@/types/sms'
import DataTable, { type Column } from '../components/DataTable'
import DateRangePicker from '../components/DateRangePicker'
import StatCard from '../components/StatCard'

const BULKGATE_PORTAL = 'https://portal.bulkgate.com/'

const KIND_LABELS: Record<string, string> = {
  offer: 'New offer',
  chat_client: 'Unread message from a garage',
  offer_reminder: 'Offers waiting, next day',
  new_request: 'New request',
  chat_garage: 'Client waiting for an answer',
  no_offers: 'No offers after a day',
  // What the first SMS was logged as, before the sweep.
  first_offer: 'New offer',
}

const STATUS: Record<SmsStatus, { label: string; tone: string }> = {
  delivered: { label: 'Delivered', tone: 'bg-green-100 text-green-700' },
  sent: { label: 'Sent', tone: 'bg-blue-100 text-blue-700' },
  queued: { label: 'On its way', tone: 'bg-blue-100 text-blue-700' },
  undelivered: { label: 'Not delivered', tone: 'bg-red-100 text-red-700' },
  failed: { label: 'Failed', tone: 'bg-red-100 text-red-700' },
  skipped: { label: 'Skipped', tone: 'bg-surface-container-high text-on-surface/70' },
}

/** Our own reasons for not sending; BulkGate's error types read well enough as they are. */
const REASONS: Record<string, string> = {
  no_number: 'no mobile on file',
  local: 'local server',
  staging: 'staging texts only the admin',
  notifications_off: 'notifications are off',
  not_configured: 'BulkGate is not set up',
}

const LEVEL_NOTICE: Record<Exclude<SmsCreditLevel, 'ok'>, { title: string; tone: string }> = {
  low: { title: `SMS credit is under ${SMS_CREDIT_LOW_EUR}€`, tone: 'border-yellow-300 bg-yellow-50 text-yellow-800' },
  critical: { title: `SMS credit is under ${SMS_CREDIT_CRITICAL_EUR}€`, tone: 'border-red-300 bg-red-50 text-red-800' },
  empty: { title: 'SMS credit has run out', tone: 'border-red-300 bg-red-50 text-red-800' },
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
const euro = (n: number) => `${n.toFixed(2)}€`

const columns: Column<AdminSmsRow>[] = [
  { key: 'at', header: 'Date', sortable: true, render: (sms) => new Date(sms.at).toLocaleString() },
  {
    key: 'to',
    header: 'To',
    render: (sms) => sms.to ? (
      <div>
        <Link
          href={`/admin/${sms.to.type === 'client' ? 'users' : 'garages'}/${sms.to.id}/`}
          className="font-medium text-primary hover:underline"
        >
          {sms.to.name}
        </Link>
        <p className="text-xs text-on-surface/60">
          {sms.to.type === 'client' ? 'Client' : 'Garage'} · {sms.to.phone || 'no mobile'}
        </p>
      </div>
    ) : '-',
  },
  {
    key: 'kind',
    header: 'Message',
    render: (sms) => (
      <div>
        <p>{KIND_LABELS[sms.kind] ?? sms.kind.replace(/_/g, ' ')}</p>
        {sms.requestId && (
          <Link href={`/admin/requests/${sms.requestId}/`} className="text-xs text-primary hover:underline">
            Request
          </Link>
        )}
      </div>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    render: (sms) => (
      <div>
        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS[sms.status].tone}`}>
          {STATUS[sms.status].label}
        </span>
        {sms.reason && (
          <p className="mt-1 text-xs text-on-surface/60">{REASONS[sms.reason] ?? sms.reason.replace(/_/g, ' ')}</p>
        )}
      </div>
    ),
  },
  { key: 'credits', header: 'Credits', render: (sms) => sms.credits ?? '-' },
]

export default function SmsPage() {
  const [from, setFrom] = useState(daysAgo(30))
  const [to, setTo] = useState(daysAgo(0))
  const [report, setReport] = useState<AdminSmsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/sms/?from=${from}&to=${to}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setReport(await res.json())
      setFailed(false)
    } catch {
      setFailed(true)
    }
    setLoading(false)
  }, [from, to])

  useEffect(() => { load() }, [load])

  const totals = report?.totals
  const show = (value: string | number | undefined) => (loading ? '...' : value ?? '-')

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <h1 className="text-2xl font-bold font-headline text-on-surface">SMS</h1>
        <DateRangePicker from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t) }} />
      </div>

      {failed && (
        <p role="alert" className="mb-6 rounded-xl bg-error-container p-4 text-sm text-on-error-container">
          The SMS report could not be loaded. Try again in a moment.
        </p>
      )}

      <CreditNotice credit={report?.credit ?? null} />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <StatCard
          icon="account_balance_wallet"
          label="Credit left"
          value={show(report?.credit ? euro(report.credit.eur) : undefined)}
          subtitle={loading ? undefined : report?.credit
            ? `${report.credit.credit} credits, about ${report.credit.smsLeft} SMS`
            : 'BulkGate did not answer'}
          color={report?.credit && report.credit.level !== 'ok' ? 'error' : 'primary'}
        />
        <StatCard icon="send" label="Sent" value={show(totals?.sent)} color="secondary" />
        <StatCard icon="check_circle" label="Delivered" value={show(totals?.delivered)} color="primary" />
        <StatCard
          icon="error"
          label="Not delivered"
          value={show(totals?.notDelivered)}
          color={totals?.notDelivered ? 'error' : 'secondary'}
        />
        <StatCard
          icon="payments"
          label="Cost"
          value={show(totals && euro(totals.eur))}
          subtitle={!loading && totals ? `${totals.credits} credits, + VAT` : undefined}
          color="secondary"
        />
      </div>

      {report && <DeliveryReports reports={report.deliveryReports} />}

      <DataTable
        columns={columns}
        data={report?.items ?? []}
        keyField="id"
        loading={loading}
        emptyMessage="No SMS in this period"
      />
    </div>
  )
}

function CreditNotice({ credit }: { credit: SmsCredit | null }) {
  if (!credit || credit.level === 'ok') return null
  const { title, tone } = LEVEL_NOTICE[credit.level]
  return (
    <div role="alert" className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${tone}`}>
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs">
          Without credit, neither clients nor garages get an SMS. Emails and notifications still go out.
        </p>
      </div>
      <a
        href={BULKGATE_PORTAL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 text-sm font-bold underline"
      >
        <Icon name="add_card" size="sm" />
        Top up at BulkGate
      </a>
    </div>
  )
}

/**
 * BulkGate only says whether an SMS arrived once this stage's address is
 * pasted into its portal. Until a first report comes the panel says how.
 */
function DeliveryReports({ reports }: { reports: AdminSmsReport['deliveryReports'] }) {
  const toast = useToast()
  const { url, lastAt } = reports
  if (!url) return null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Copied')
    } catch {
      toast.error('Could not copy', 'Select the address and copy it by hand.')
    }
  }

  return (
    <details
      open={!lastAt}
      className="mb-6 rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-5"
    >
      <summary className="cursor-pointer text-sm font-semibold text-on-surface">
        {lastAt
          ? `Delivery reports are on (last one ${new Date(lastAt).toLocaleString()})`
          : 'Turn on delivery reports to see which SMS arrived'}
      </summary>
      <p className="mt-3 text-sm text-on-surface/70">
        In BulkGate: Modules &amp; APIs, open this API, Settings, Web hooks, Delivery reports. Paste this address and
        leave the three checkboxes off. It is private: anyone who has it can report deliveries.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-surface-container p-3 text-xs text-on-surface">{url}</code>
        <Button size="sm" variant="outline" onClick={copy}>Copy</Button>
      </div>
    </details>
  )
}
