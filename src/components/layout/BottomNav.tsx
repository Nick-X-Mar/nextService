'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import Icon from '@/components/ui/Icon'
import { useNotifications } from '@/contexts/NotificationsContext'
import { resolveActiveHref, type ActiveNavItem } from '@/utils/activeNav'
import { useEffect } from 'react'
import NavBadge from './NavBadge'
import type { AttentionKey } from '@/hooks/useAttention'

interface NavItem extends ActiveNavItem {
  label: string
  icon: string
  /** How many things wait behind this destination. Hidden when 0. */
  badge?: number
  /** What the badge counts, for screen readers. */
  badgeLabel?: string
  /** Pulses while more of it came in than when this screen was last open. */
  attention?: AttentionKey
  /** Gone inside the installed app (`.browser-only`, globals.css). */
  browserOnly?: boolean
}

export default function BottomNav() {
  const { userType, client, garage } = useAuth()
  const { threads, availableRequests, offersNeedingAttention, isNew, markSeen } = useNotifications()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const currentTab = searchParams.get('tab')

  const clientNavItems: NavItem[] = client ? [
    { label: 'Αρχική', icon: 'home', href: '/', matchPaths: ['/'] },
    { label: 'Αιτήματα', icon: 'build', href: `/requests/${client.id}`, matchPaths: [`/requests/${client.id}`] },
    { label: 'Μηνύματα', icon: 'chat_bubble', href: `/requests/${client.id}/chats`, matchPaths: [`/requests/${client.id}/chats`], badge: threads, attention: 'threads' },
    { label: 'Πληρωμές', icon: 'receipt_long', href: `/requests/${client.id}/payments`, matchPaths: [`/requests/${client.id}/payments`] },
    { label: 'Προφίλ', icon: 'person', href: `/profile/${client.id}`, matchPaths: [`/profile/`] },
  ] : [
    { label: 'Αρχική', icon: 'home', href: '/', matchPaths: ['/'] },
    { label: 'Σύνδεση', icon: 'login', href: '/login', matchPaths: ['/login'] },
    { label: 'Εφαρμογή', icon: 'install_mobile', href: '/app/', matchPaths: ['/app'], browserOnly: true },
  ]

  // Pending validation: the app tabs would all be empty, so the only
  // destination is the application status screen.
  const garagePendingNavItems: NavItem[] = garage ? [
    { label: 'Κατάσταση', icon: 'hourglass_top', href: `/garage-dashboard/${garage.id}`, matchPaths: [`/garage-dashboard/${garage.id}`] },
    { label: 'Αρχική', icon: 'home', href: '/', matchPaths: ['/'] },
  ] : []

  const garageNavItems: NavItem[] = garage ? [
    { label: 'Αιτήματα', icon: 'list_alt', href: `/garage-dashboard/${garage.id}?tab=requests`, matchTab: 'requests', matchPaths: [`/garage-dashboard/${garage.id}`], badge: availableRequests, badgeLabel: 'αιτήματα σε αναμονή προσφοράς', attention: 'requests' },
    { label: 'Προσφορές', icon: 'local_offer', href: `/garage-dashboard/${garage.id}?tab=offers`, matchTab: 'offers', badge: offersNeedingAttention, badgeLabel: 'προσφορές που περιμένουν κίνηση', attention: 'offers' },
    { label: 'Ραντεβού', icon: 'calendar_today', href: `/garage-dashboard/${garage.id}?tab=appointments`, matchTab: 'appointments' },
    { label: 'Μηνύματα', icon: 'chat', href: `/garage-dashboard/${garage.id}/chats`, matchPaths: [`/garage-dashboard/${garage.id}/chats`], badge: threads, badgeLabel: 'συνομιλίες με νέα μηνύματα', attention: 'threads' },
    { label: 'Ρυθμίσεις', icon: 'settings', href: `/garage-dashboard/${garage.id}?tab=settings`, matchTab: 'settings' },
  ] : []

  const navItems = userType === 'garage'
    ? (garage?.isActive ? garageNavItems : garagePendingNavItems)
    : clientNavItems

  const activeHref = resolveActiveHref(navItems, pathname, currentTab)

  // The screen that is open has been seen, up to what it shows now.
  const activeAttention = navItems.find((item) => item.href === activeHref)?.attention
  useEffect(() => {
    if (activeAttention) markSeen(activeAttention)
  }, [activeAttention, markSeen])

  // Don't show bottom nav on desktop
  if (!navItems.length) return null

  return (
    // Solid, like the header's menu: see-through, it took the colour of the
    // landing photo behind it.
    <nav className="fixed bottom-0 w-full z-50 md:hidden rounded-t-3xl bg-surface border-t border-outline-variant/20 shadow-[0_-4px_20px_0_rgba(0,0,0,0.04)]">
      {/* Each tab takes an equal share (`flex-1 min-w-0`) instead of sizing to
          its label. The garage's five tabs used to add up past the screen on a
          320px phone, pushing Ρυθμίσεις off the right edge entirely; equal
          shares plus a truncating label keep every tab reachable. The active
          pill's padding is horizontal-free for the same reason — it used to add
          32px to whichever tab happened to be selected. */}
      <div className="flex items-center h-16 px-2">
        {navItems.map((item) => {
          const active = item.href === activeHref
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 mx-0.5 rounded-2xl active:scale-90 duration-200 ${item.browserOnly ? 'browser-only' : ''} ${
                active
                  ? 'text-primary bg-primary-container/10'
                  : // Not on-surface/60: at 9–10px that grey fell short of the 4.5:1 contrast small text needs.
                    'text-on-surface-variant hover:text-primary-container'
              }`}
            >
              <span className="relative">
                <Icon name={item.icon} filled={active} />
                <NavBadge
                  count={item.badge ?? 0}
                  label={item.badgeLabel}
                  pulse={!active && !!item.attention && isNew(item.attention)}
                  className="absolute -top-1 -right-2"
                />
              </span>
              {/* In sentence case, as Material has it: in capitals the five
                  Greek labels fit a 360px phone only at 9–10px, too small to
                  read. Lower case fits at 11px there and 12px from 390px. */}
              <span className="font-body text-[11px] min-[390px]:text-xs font-bold mt-1 max-w-full truncate">
                {item.label}
              </span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
