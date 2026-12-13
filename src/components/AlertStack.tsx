'use client'

import { useEffect, useId, useState } from 'react'
import Icon from '@/components/ui/Icon'
import Spinner from '@/components/Spinner'
import { useNotifications } from '@/contexts/NotificationsContext'
import { useNavigation } from '@/hooks/useNavigation'
import type { Alert } from '@/types/alerts'

interface AlertStackProps {
  /** Show at most this many; the rest wait until these are dealt with. */
  max?: number
  className?: string
  /**
   * `compact` is one line naming what waits, which opens into the cards in
   * place. For the screens that are not the user's main one: three full cards
   * took a phone's whole first screen on every tab, Ρυθμίσεις included.
   */
  variant?: 'full' | 'compact'
}

const SEVERITY_ORDER: Alert['severity'][] = ['urgent', 'action', 'info']

// Severity is the only thing that changes the look. `urgent` is reserved for
// things with a deadline — a deposit that gates a booking, a same-day
// appointment — so it keeps its weight instead of becoming the default.
const TONE: Record<Alert['severity'], { wrap: string; badge: string; button: string }> = {
  info: {
    wrap: 'bg-surface-container-low border-outline-variant/30',
    badge: 'bg-surface-container-high text-on-surface-variant',
    button: 'bg-surface-variant text-on-surface-variant hover:bg-surface-container-high',
  },
  action: {
    wrap: 'bg-primary/5 border-primary/20',
    badge: 'bg-primary/10 text-primary',
    button: 'bg-primary text-on-primary',
  },
  urgent: {
    wrap: 'bg-error-container/25 border-error/25',
    badge: 'bg-error-container/50 text-error',
    button: 'bg-error text-on-error',
  },
}

/**
 * The standing notices for whoever is signed in — unread messages, new offers,
 * a booking that needs paying, an appointment tomorrow.
 *
 * Renders nothing when there is nothing pending, so pages can drop it in
 * unconditionally. Content comes from `NotificationsContext`, so this shares the
 * app shell's single poll and clears itself once the underlying thing is dealt
 * with, rather than needing to be dismissed.
 */
export default function AlertStack({ max = 3, className = '', variant = 'full' }: AlertStackProps) {
  const { alerts, markSeen } = useNotifications()
  const { navigate, isNavigating } = useNavigation()
  const [open, setOpen] = useState(false)
  const listId = useId()
  const expanded = variant === 'full' || open

  // The cards are on screen: what they say has been seen.
  useEffect(() => {
    if (expanded && alerts.length > 0) markSeen('alerts')
  }, [expanded, alerts.length, markSeen])

  if (alerts.length === 0) return null

  if (!expanded) {
    const worst = SEVERITY_ORDER.find((sev) => alerts.some((a) => a.severity === sev)) ?? 'info'
    const tone = TONE[worst]
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        aria-controls={listId}
        className={`w-full min-h-11 border rounded-xl px-3 py-2 flex items-center gap-3 text-left ${tone.wrap} ${className}`}
      >
        <span className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${tone.badge}`}>
          <Icon name="notifications_active" filled size="sm" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-on-surface">
            {alerts.length === 1 ? '1 ειδοποίηση' : `${alerts.length} ειδοποιήσεις`}
          </span>
          <span className="block text-xs text-on-surface-variant truncate">
            {alerts.map((a) => a.title).join(' · ')}
          </span>
        </span>
        <span className="text-xs font-bold text-primary flex-shrink-0">Δες τες</span>
      </button>
    )
  }

  const shown = alerts.slice(0, max)
  const hidden = alerts.length - shown.length

  return (
    <div id={listId} className={`flex flex-col gap-3 ${className}`}>
      {shown.map((alert) => {
        const tone = TONE[alert.severity]
        const busy = isNavigating(alert.href)
        return (
          <div
            key={alert.id}
            className={`border rounded-xl p-4 flex items-start gap-3 ${tone.wrap}`}
          >
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${tone.badge}`}
            >
              <Icon name={alert.icon} filled size="md" />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-on-surface">{alert.title}</p>
              {alert.detail && (
                <p className="text-xs text-on-surface-variant mt-0.5 truncate">{alert.detail}</p>
              )}
            </div>

            <button
              onClick={() => navigate(alert.href)}
              disabled={busy}
              className={`flex-shrink-0 self-center inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-transform active:scale-95 disabled:opacity-70 ${tone.button}`}
            >
              {busy ? <Spinner size="sm" /> : <Icon name="arrow_forward" size="sm" />}
              {alert.cta}
            </button>
          </div>
        )
      })}

      {(hidden > 0 || variant === 'compact') && (
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-xs text-on-surface-variant">
            {hidden > 0 && <>+{hidden} ακόμη {hidden === 1 ? 'ειδοποίηση' : 'ειδοποιήσεις'}</>}
          </p>
          {variant === 'compact' && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-expanded
              aria-controls={listId}
              className="relative text-xs font-bold text-on-surface-variant hover:text-on-surface before:absolute before:-inset-y-3 before:-inset-x-2 before:content-['']"
            >
              Σύμπτυξη
            </button>
          )}
        </div>
      )}
    </div>
  )
}
