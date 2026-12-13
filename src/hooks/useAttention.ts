'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { NotificationSummary } from '@/types/alerts'

/**
 * What is new since the user last looked — not just what is there.
 *
 * Garages keep the app open and glance at it now and then, so a badge that
 * always reads «9+» tells them nothing. Each count is remembered at the moment
 * its screen was last open (`markSeen`); while it is higher than that, the
 * destination pulses in the nav, and the sum shows on the browser tab's title
 * and, in the installed app, on its icon.
 *
 * Remembered per account in localStorage, so a request that arrived overnight
 * is still new the next morning. A count the user has never seen starts as
 * seen: a first visit should not light up everything at once.
 */
export type AttentionKey = 'requests' | 'offers' | 'threads' | 'openThreads' | 'appointmentThreads' | 'alerts'

type Seen = Partial<Record<AttentionKey, number>>

const countsOf = (s: NotificationSummary): Record<AttentionKey, number> => ({
  requests: s.availableRequests,
  offers: s.offersNeedingAttention,
  threads: s.threads,
  openThreads: s.openThreads,
  appointmentThreads: s.appointmentThreads,
  alerts: s.alerts.length,
})

/** What adds up to the number on the tab's title and the app's icon. */
const TOTAL_KEYS: Record<'client' | 'garage', AttentionKey[]> = {
  garage: ['requests', 'offers', 'threads'],
  client: ['threads', 'alerts'],
}

export function useAttention(summary: NotificationSummary, loaded: boolean, userId: string | null, userType: string | null) {
  const storageKey = userId ? `attention:${userId}` : null
  const [seen, setSeen] = useState<Seen>({})
  const seenFor = useRef<string | null>(null)

  // Load what this account had seen.
  useEffect(() => {
    if (!storageKey) { setSeen({}); seenFor.current = null; return }
    try { setSeen(JSON.parse(localStorage.getItem(storageKey) || '{}') as Seen) } catch { setSeen({}) }
    seenFor.current = storageKey
  }, [storageKey])

  const save = useCallback((next: Seen) => {
    if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* private mode */ }
  }, [storageKey])

  // A count seen for the first time starts as seen; a count that fell (a
  // request answered, a chat read) lowers the mark, so the next arrival shows.
  useEffect(() => {
    if (!loaded || !storageKey || seenFor.current !== storageKey) return
    const counts = countsOf(summary)
    setSeen((prev) => {
      let changed = false
      const next: Seen = { ...prev }
      for (const key of Object.keys(counts) as AttentionKey[]) {
        if (next[key] === undefined || counts[key] < (next[key] as number)) {
          next[key] = counts[key]
          changed = true
        }
      }
      if (changed) save(next)
      return changed ? next : prev
    })
  }, [summary, loaded, storageKey, save])

  const counts = countsOf(summary)
  const fresh = (key: AttentionKey) => Math.max(0, counts[key] - (seen[key] ?? counts[key]))

  const isNew = useCallback((key: AttentionKey) => fresh(key) > 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seen, summary])

  const markSeen = useCallback((key: AttentionKey) => {
    const count = countsOf(summary)[key]
    setSeen((prev) => {
      if (prev[key] === count) return prev
      const next = { ...prev, [key]: count }
      save(next)
      return next
    })
  }, [summary, save])

  const total = userType === 'garage' || userType === 'client'
    ? TOTAL_KEYS[userType].reduce((sum, key) => sum + fresh(key), 0)
    : 0

  // The tab's title and the installed app's icon carry the number, for a
  // glance from another tab or from the home screen.
  useEffect(() => {
    const strip = (t: string) => t.replace(/^\(\d+\+?\) /, '')
    const apply = () => {
      const base = strip(document.title)
      const want = total > 0 ? `(${total > 99 ? '99+' : total}) ${base}` : base
      if (document.title !== want) document.title = want
    }
    apply()
    // Next sets the title again on every navigation; put the number back.
    const titleEl = document.querySelector('title')
    const observer = titleEl ? new MutationObserver(apply) : null
    if (titleEl && observer) observer.observe(titleEl, { childList: true, characterData: true, subtree: true })
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    if (total > 0) nav.setAppBadge?.(total).catch(() => {})
    else nav.clearAppBadge?.().catch(() => {})
    return () => observer?.disconnect()
  }, [total])

  // Signing out leaves no number behind.
  useEffect(() => () => {
    document.title = document.title.replace(/^\(\d+\+?\) /, '')
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> }
    nav.clearAppBadge?.().catch(() => {})
  }, [])

  return { isNew, markSeen, attentionTotal: total }
}
