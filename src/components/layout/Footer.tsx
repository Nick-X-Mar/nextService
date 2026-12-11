'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { OPEN_CONSENT_EVENT, isMeasuredHost } from '@/lib/analytics'
// Imported for its hashed, long-cached address (see TopHeader).
import logo from '../../../public/images/next_logo.svg'

const socialLinks = [
  { icon: 'mail', label: 'Email', href: 'mailto:info@nextservice.gr' },
  { icon: 'facebook', label: 'Facebook', href: 'https://facebook.com/nextservice.gr', isBrand: true },
  { icon: 'share', label: 'Κοινοποίηση', href: '#share' },
]

// Trailing slashes are required — `trailingSlash: true` means a slashless href
// costs every crawler an extra 308 hop before it reaches the page.
const footerLinks = [
  { label: 'Σχετικά', href: '/about/' },
  { label: 'Συχνές Ερωτήσεις', href: '/faq/' },
  { label: 'Περιοχές', href: '/locations/' },
  { label: 'Κόστος εργασιών', href: '/kostos/' },
  { label: 'Όροι Χρήσης', href: '/terms/' },
  { label: 'Πολιτική Απορρήτου', href: '/privacy/' },
  { label: 'Επικοινωνία', href: '/contact/' },
  // Not inside the installed app itself (`.browser-only`, globals.css).
  { label: 'Εφαρμογή', href: '/app/', className: 'browser-only' },
]

export default function Footer() {
  // After mount: the host is only known in the browser, and only there is the question asked.
  const [measured, setMeasured] = useState(false)
  useEffect(() => setMeasured(isMeasuredHost()), [])
  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'NextService',
          text: 'Βρες τον καλύτερο συνεργείο για το αυτοκίνητό σου!',
          url: window.location.origin,
        })
      } catch {
        // User cancelled share
      }
    }
  }

  return (
    <footer className="bg-surface-container-highest border-t border-outline-variant/30 text-on-surface">
      <div className="max-w-7xl mx-auto px-5 py-10">
        {/* Top: Logo + Description */}
        <div className="flex flex-col md:flex-row items-center md:items-start gap-6 mb-8">
          <Link href="/" className="shrink-0">
            <Image
              src={logo}
              alt="NextService"
              width={118}
              height={40}
              className="h-10 w-auto"
            />
          </Link>
          <p className="text-sm text-on-surface-variant text-center md:text-left max-w-lg leading-relaxed">
            Η πλατφόρμα που συνδέει ιδιοκτήτες οχημάτων με αξιόπιστα συνεργεία.
            Βρες τον κατάλληλο επαγγελματία για το αυτοκίνητό σου, γρήγορα και εύκολα.
          </p>
        </div>

        {/* Divider */}
        <div className="border-b border-outline-variant/20 mb-8" />

        {/* Middle: Links + Social */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 mb-8">
          {/* Navigation Links */}
          <nav className="flex flex-wrap items-center justify-center gap-x-6">
            {footerLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className={`inline-block py-2.5 text-sm text-on-surface-variant hover:text-on-surface transition-colors ${link.className ?? ''}`}
              >
                {link.label}
              </Link>
            ))}
            {measured && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}
                className="inline-block py-2.5 text-sm text-on-surface-variant hover:text-on-surface transition-colors"
              >
                Ρυθμίσεις cookies
              </button>
            )}
          </nav>

          {/* Social Links */}
          <div className="flex items-center gap-3">
            {socialLinks.map((social) => {
              // The whole 40px circle is the tap target. The links used to sit
              // inside a <button>, so only their 16px icon actually navigated.
              const circle =
                'w-10 h-10 rounded-full border border-outline-variant/30 flex items-center justify-center hover:bg-surface-container-high transition-colors group active:scale-95'
              const iconClass = 'text-on-surface-variant group-hover:text-primary transition-colors'
              if (social.href === '#share') {
                return (
                  <button key={social.label} type="button" onClick={handleShare} className={circle} aria-label={social.label}>
                    <Icon name="share" size="sm" className={iconClass} />
                  </button>
                )
              }
              return (
                <Link
                  key={social.label}
                  href={social.href}
                  {...(social.isBrand ? { target: '_blank', rel: 'noreferrer' } : {})}
                  className={circle}
                  aria-label={social.label}
                >
                  {social.isBrand ? (
                    <svg className={`w-4 h-4 ${iconClass}`} fill="currentColor" viewBox="0 0 24 24">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                    </svg>
                  ) : (
                    <Icon name={social.icon} size="sm" className={iconClass} />
                  )}
                </Link>
              )
            })}
          </div>
        </div>

        {/* Bottom: Copyright */}
        <div className="border-t border-outline-variant/20 pt-6">
          <p className="text-xs text-on-surface-variant text-center">
            &copy; {new Date().getFullYear()} NextService. Με επιφύλαξη παντός δικαιώματος.
          </p>
        </div>
      </div>
    </footer>
  )
}
