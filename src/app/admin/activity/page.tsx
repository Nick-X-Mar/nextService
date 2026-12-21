'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Button, Spinner } from '@/components'
import Icon from '@/components/ui/Icon'
import type { ActivityLine, ActivityReport, ActivityThread, FormVisitor } from '@/lib/activity'
import StatCard from '../components/StatCard'

const ATHENS = 'Europe/Athens'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: ATHENS }).format(new Date())
const shiftDay = (day: string, by: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10)
}
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ATHENS })

const TONE: Record<ActivityLine['tone'], string> = {
  good: 'bg-green-500',
  bad: 'bg-red-500',
  neutral: 'bg-outline-variant',
}

const FURTHEST: Record<FormVisitor['furthest'], { label: string; tone: string }> = {
  sent: { label: 'Sent a request', tone: 'bg-green-100 text-green-700' },
  step2: { label: 'Reached step 2', tone: 'bg-amber-100 text-amber-800' },
  step1: { label: 'Step 1 only', tone: 'bg-surface-container-high text-on-surface/70' },
  visit: { label: 'Did not open the form', tone: 'bg-surface-container-high text-on-surface/70' },
}

/**
 * Everything that happened on one day, as people would tell it: each request's and
 * account's story, then every visitor of the request form with how far they got and
 * what they were shown. Read from EventLogs by /api/admin/activity.
 */
export default function AdminActivityPage() {
  const [day, setDay] = useState(today)
  const [report, setReport] = useState<ActivityReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const res = await fetch(`/api/admin/activity/?day=${day}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setReport(await res.json())
    } catch {
      setFailed(true)
      setReport(null)
    }
    setLoading(false)
  }, [day])

  useEffect(() => { load() }, [load])

  const totals = report?.totals
  const show = (value: number | undefined) => (loading ? '...' : value ?? '-')
  const isToday = day === today()

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <h1 className="text-2xl font-bold font-headline text-on-surface">Activity</h1>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day">
            <Icon name="chevron_left" size="sm" />
          </Button>
          <input
            type="date"
            value={day}
            max={today()}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            aria-label="Day"
            className="rounded-lg border border-outline-variant/30 bg-surface-container-lowest px-3 py-1.5 text-sm text-on-surface"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDay(shiftDay(day, 1))}
            disabled={isToday}
            aria-label="Next day"
          >
            <Icon name="chevron_right" size="sm" />
          </Button>
          {!isToday && <Button size="sm" variant="ghost" onClick={() => setDay(today())}>Today</Button>}
          <Button size="sm" variant="ghost" onClick={load} loading={loading} aria-label="Reload">
            {!loading && <Icon name="refresh" size="sm" />}
          </Button>
        </div>
      </div>

      {failed && (
        <p role="alert" className="mb-6 rounded-xl bg-error-container p-4 text-sm text-on-error-container">
          The activity could not be loaded. Try again in a moment.
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        <StatCard icon="person" label="Visitors" value={show(totals?.visitors)} color="secondary" />
        <StatCard icon="directions_car" label="Opened the form" value={show(totals?.formVisitors)} color="secondary" />
        <StatCard icon="edit_note" label="Reached step 2" value={show(totals?.reachedStep2)} color="secondary" />
        <StatCard icon="send" label="Requests sent" value={show(totals?.requestsSent)} color="primary" />
        <StatCard icon="chat" label="SMS sent" value={show(totals?.smsSent)} color="secondary" />
        <StatCard icon="link" label="SMS links opened" value={show(totals?.smsOpened)} color="secondary" />
        <StatCard icon="visibility" label="Requests whose offers were opened" value={show(totals?.offersViewed)} color="secondary" />
        <StatCard icon="event_available" label="Bookings" value={show(totals?.bookings)} color="primary" />
      </div>

      {loading && !report && (
        <div className="flex justify-center py-16 text-primary"><Spinner size="lg" /></div>
      )}

      {report && (
        <>
          <Section title="Requests and accounts" count={report.threads.length} empty="Nothing happened on a request or an account.">
            <div className="grid gap-4 lg:grid-cols-2">
              {report.threads.map((thread) => <ThreadCard key={thread.key} thread={thread} />)}
            </div>
          </Section>

          <Section title="Request form visitors" count={report.visitors.length} empty="Nobody opened the request form.">
            <div className="grid gap-4 lg:grid-cols-2">
              {report.visitors.map((visitor) => <VisitorCard key={visitor.visitId} visitor={visitor} />)}
            </div>
          </Section>

          <Section title="Other visits" count={report.otherVisits.reduce((n, v) => n + v.count, 0)} empty="No other visits.">
            <div className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest divide-y divide-outline-variant/10">
              {report.otherVisits.map((v) => (
                <div key={v.path} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 truncate text-on-surface">{v.path}</span>
                  <span className="font-semibold text-on-surface/70">{v.count}</span>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}
    </div>
  )
}

function Section({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-3 text-lg font-bold text-on-surface">
        {title} <span className="text-sm font-semibold text-on-surface/50">{count}</span>
      </h2>
      {count === 0 ? <p className="text-sm text-on-surface/60">{empty}</p> : children}
    </section>
  )
}

function Lines({ lines, showWho = true }: { lines: ActivityLine[]; showWho?: boolean }) {
  return (
    <ol className="space-y-1.5">
      {lines.map((l, i) => (
        <li key={`${l.at}-${i}`} className="flex items-start gap-2 text-sm">
          <span className="w-11 shrink-0 font-mono text-xs leading-5 text-on-surface/50">{time(l.at)}</span>
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${TONE[l.tone]}`} />
          <span className={`min-w-0 ${l.tone === 'bad' ? 'text-red-700' : 'text-on-surface'}`}>
            {showWho && <span className="font-semibold">{l.who}: </span>}
            {l.text}
          </span>
        </li>
      ))}
    </ol>
  )
}

function ThreadCard({ thread }: { thread: ActivityThread }) {
  return (
    <div className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          {thread.href ? (
            <Link href={thread.href} className="font-semibold text-primary hover:underline">{thread.title}</Link>
          ) : (
            <p className="font-semibold text-on-surface">{thread.title}</p>
          )}
          {thread.subtitle && <p className="text-xs text-on-surface/60">{thread.subtitle}</p>}
        </div>
        <span className="shrink-0 text-xs text-on-surface/50">{time(thread.lastAt)}</span>
      </div>
      <Lines lines={thread.lines} />
    </div>
  )
}

function VisitorCard({ visitor }: { visitor: FormVisitor }) {
  const furthest = FURTHEST[visitor.furthest]
  const source = visitor.from === 'sms' ? 'an SMS' : visitor.from === 'push' ? 'a notification' : visitor.referrer
  return (
    <div className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-on-surface">
            {visitor.car || visitor.category || 'Visitor'}
            {visitor.car && visitor.category && <span className="font-normal text-on-surface/70"> · {visitor.category}</span>}
          </p>
          <p className="truncate text-xs text-on-surface/60">
            {visitor.mobile ? 'Phone' : 'Computer'}
            {visitor.landing && <> · landed on {visitor.landing}</>}
            {source && <> · from {source}</>}
          </p>
        </div>
        <span className="shrink-0 text-xs text-on-surface/50">{time(visitor.firstAt)}–{time(visitor.lastAt)}</span>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5 text-[11px] font-bold">
        <span className={`rounded-full px-2 py-0.5 ${furthest.tone}`}>{furthest.label}</span>
        {visitor.estimate && (
          <span className={`rounded-full px-2 py-0.5 ${visitor.estimate.found ? 'bg-green-100 text-green-700' : 'bg-surface-container-high text-on-surface/70'}`}>
            {visitor.estimate.found ? `Estimate from ${visitor.estimate.price}€` : 'No estimate shown'}
          </span>
        )}
        {visitor.step2Fields.map((f) => (
          <span key={f} className="rounded-full bg-blue-100 px-2 py-0.5 text-blue-700">{f}</span>
        ))}
      </div>

      <p className={`mb-2 text-sm ${visitor.furthest === 'sent' ? 'text-green-700' : 'text-red-700'}`}>
        {visitor.requestId
          ? <Link href={`/admin/requests/${visitor.requestId}/`} className="hover:underline">{visitor.ended}</Link>
          : visitor.ended}
      </p>

      <details>
        <summary className="cursor-pointer text-xs font-semibold text-primary">Every step ({visitor.lines.length})</summary>
        <div className="mt-2"><Lines lines={visitor.lines} showWho={false} /></div>
      </details>
    </div>
  )
}
