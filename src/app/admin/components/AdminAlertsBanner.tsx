'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { styles } from '@/styles/styles'
import { pollWhileVisible } from '@/lib/pollWhileVisible'
import type { SmsCredit } from '@/lib/sms-credit'

interface AdminAlerts {
  pendingGarages: number
  failedPayments: number
  openErrorGroups: number
  declaredSettlements: number
  /** Null while there is enough of it. */
  smsCredit: SmsCredit | null
}

// Slower than the app-side poll: none of these change minute to minute, and the
// server caches for 60s anyway.
const POLL_INTERVAL_MS = 2 * 60 * 1000

/**
 * The admin equivalent of the client-facing alert stack: the handful of counts
 * that mean somebody is waiting on you.
 *
 * Renders nothing when everything is at zero, so a quiet system stays quiet —
 * a banner that is always present stops being read.
 */
export default function AdminAlertsBanner() {
  const [alerts, setAlerts] = useState<AdminAlerts | null>(null)
  const pathname = usePathname()

  // The dashboard already leads with these as cards and repeats the approvals
  // count as a sidebar badge. A third copy in a banner directly above them is
  // noise, and noise is what teaches people to scroll past the banner on the
  // pages where it is the only signal. The SMS credit has no card there, so it
  // is the one thing the banner still says.
  const isDashboard = pathname === '/admin/dashboard' || pathname === '/admin/dashboard/'

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await fetch('/api/admin/alerts/')
        if (!res.ok) return
        const data = await res.json()
        if (!cancelled && data?.success) setAlerts(data)
      } catch {
        /* silent — non-critical chrome */
      }
    }

    load()
    const stopPolling = pollWhileVisible(load, POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      stopPolling()
    }
  }, [])

  if (!alerts) return null

  const counts: Array<{ href: string; label: string; count: number; tone: string }> = [
    {
      href: '/admin/garages/?tab=pending',
      label: alerts.pendingGarages === 1 ? 'συνεργείο περιμένει έγκριση' : 'συνεργεία περιμένουν έγκριση',
      count: alerts.pendingGarages,
      tone: 'bg-primary/10 text-primary',
    },
    {
      href: '/admin/payments/',
      label: alerts.failedPayments === 1 ? 'αποτυχημένη πληρωμή' : 'αποτυχημένες πληρωμές',
      count: alerts.failedPayments,
      tone: 'bg-error-container/40 text-error',
    },
    {
      href: '/admin/commissions/',
      label: alerts.declaredSettlements === 1 ? 'πληρωμή συνεργείου προς έλεγχο' : 'πληρωμές συνεργείων προς έλεγχο',
      count: alerts.declaredSettlements ?? 0,
      tone: 'bg-primary/10 text-primary',
    },
    {
      href: '/admin/errors/',
      label: alerts.openErrorGroups === 1 ? 'ανοιχτό σφάλμα' : 'ανοιχτά σφάλματα',
      count: alerts.openErrorGroups,
      tone: 'bg-error-container/40 text-error',
    },
  ]
  const items: Array<{ href: string; label: string; count: number | string; tone: string }> = isDashboard
    ? []
    : counts.filter((item) => item.count > 0)
  if (alerts.smsCredit) {
    const { level, eur } = alerts.smsCredit
    items.push({
      href: '/admin/sms/',
      label: level === 'empty' ? 'τελείωσε το υπόλοιπο για SMS' : 'υπόλοιπο για SMS, τελειώνει',
      count: `${eur.toFixed(2).replace('.', ',')}€`,
      tone: level === 'low' ? 'bg-primary/10 text-primary' : 'bg-error-container/40 text-error',
    })
  }

  if (items.length === 0) return null

  return (
    <div className="border-b border-outline-variant/20 bg-surface-container-low px-4 lg:px-6 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-on-surface/60">
          Χρειάζονται προσοχή
        </span>
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`inline-flex items-center gap-2 text-sm text-on-surface/80 hover:text-on-surface transition-colors ${styles.hitArea}`}
          >
            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${item.tone}`}>
              {item.count}
            </span>
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  )
}
