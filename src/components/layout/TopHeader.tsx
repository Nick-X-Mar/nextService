'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import Icon from '@/components/ui/Icon'
import Spinner from '@/components/Spinner'
import { styles } from '@/styles/styles'
import { useAsyncTask } from '@/hooks/useAsyncTask'
import { useNavigation } from '@/hooks/useNavigation'
import { clearFormData } from '@/utils/formStorage'
import NewRequestBell from './NewRequestBell'
// Imported, not linked from /images/: the build gives an imported file a hashed
// name under /_next/static/, which browsers keep for a year. Amplify serves
// public/ with max-age=5, so the logo was asked for again on every page.
import logo from '../../../public/images/next_logo.svg'
import logoOnDark from '../../../public/images/next_logo_on_dark.svg'

export default function TopHeader() {
  const { userType, client, garage, logout } = useAuth()
  const { run, isPending } = useAsyncTask()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { navigate, isNavigating } = useNavigation()
  const NEW_REQUEST = '/?open=1'
  const pathname = usePathname()

  const isLanding = pathname === '/'

  const displayName = userType === 'garage'
    ? garage?.companyName
    : client?.firstName || null

  return (
    <header className={`w-full z-50 ${isLanding ? 'absolute top-0 bg-transparent' : 'sticky top-0 bg-surface/80 backdrop-blur-xl shadow-sm'}`}>
      <div className="flex items-center justify-between px-5 md:px-6 h-16 max-w-screen-2xl mx-auto">
        {/* Left: Logo */}
        <div className="flex items-center gap-3">
          <button
            // 44px; the negative margin keeps the icon where the 40px button had it.
            className="md:hidden p-2.5 -m-0.5 rounded-full hover:bg-surface-container transition-colors active:scale-95"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? 'Κλείσιμο μενού' : 'Μενού'}
            aria-expanded={mobileMenuOpen}
          >
            <Icon name={mobileMenuOpen ? 'close' : 'menu'} className={isLanding ? 'text-white' : 'text-on-surface'} />
          </button>
          <Link href={userType === 'garage' && garage ? `/garage-dashboard/${garage.id}` : '/'} className="flex items-center">
            <Image
              src={isLanding ? logoOnDark : logo}
              alt="NextService"
              width={142}
              height={48}
              className="h-12 w-auto"
            />
          </Link>
        </div>

        {/* Center: Desktop nav links */}
        <nav className="hidden md:flex items-center gap-8 font-body text-sm font-medium">
          {/* Guests still see Αρχική + Επαγγελματίες links */}
          {(!userType || userType === 'guest') && (
            <>
              <Link href="/" className={`${styles.hitArea} ${isLanding ? 'text-white/80 hover:text-white' : 'text-secondary hover:text-on-surface'} transition-colors`}>
                Αρχική
              </Link>
              <Link href="/register-professional/" className={`${styles.hitArea} ${isLanding ? 'text-white/80 hover:text-white' : 'text-secondary hover:text-on-surface'} transition-colors`}>
                Επαγγελματίες
              </Link>
              <Link href="/app/" className={`browser-only ${styles.hitArea} ${isLanding ? 'text-white/80 hover:text-white' : 'text-secondary hover:text-on-surface'} transition-colors`}>
                Εφαρμογή
              </Link>
            </>
          )}
          {/* Logged-in clients see ONLY the "Νέο Αίτημα" CTA — every other
              navigation item lives in the sidebar / bottom nav. */}
          {userType === 'client' && client && (
            <button
              onClick={() => { clearFormData(); navigate(NEW_REQUEST) }}
              disabled={isNavigating(NEW_REQUEST)}
              className="inline-flex items-center gap-2 min-h-11 px-4 rounded-lg bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-md active:scale-95 transition-all"
            >
              {isNavigating(NEW_REQUEST) ? <Spinner size="sm" /> : <Icon name="add_circle" size="sm" filled />}
              Νέο Αίτημα
            </button>
          )}
          {userType === 'garage' && garage && (
            <Link href={`/garage-dashboard/${garage.id}/`} className={`${styles.hitArea} text-secondary hover:text-on-surface transition-colors`}>
              Πίνακας Συνεργείου
            </Link>
          )}
        </nav>

        {/* Right: Actions */}
        <div className="flex items-center gap-3">
          {!userType || userType === 'guest' ? (
            <>
              <Link
                href="/login/"
                className={`inline-flex items-center min-h-11 px-5 rounded-lg text-sm font-bold active:scale-95 transition-all ${isLanding ? 'bg-white/20 backdrop-blur-sm text-white border border-white/30 hover:bg-white/30' : 'bg-gradient-to-br from-primary to-primary-container text-on-primary shadow-md'}`}
              >
                Σύνδεση
              </Link>
            </>
          ) : (
            <div className="flex items-center gap-2">
              {/* Renders nothing for clients and for garages still under review. */}
              <NewRequestBell />
              {/* On the landing page this sits on a photo, where a grey circle and a
                  grey icon disappear entirely — hence the same amber gradient as the
                  Νέο Αίτημα button, and a red logout. The whole chip is the link, not
                  just the initial inside it. */}
              {userType === 'client' && client ? (
                <Link
                  href={`/profile/${client.id}/`}
                  aria-label="Το προφίλ μου"
                  className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-gradient-to-br from-primary to-primary-container text-on-primary shadow-md active:scale-95 transition-all"
                >
                  <span className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                    <Icon name="person" size="sm" filled className="text-on-primary" />
                  </span>
                  {displayName && (
                    <span className="hidden md:block text-sm font-bold truncate max-w-[140px]">
                      {displayName}
                    </span>
                  )}
                </Link>
              ) : (
                <div className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-gradient-to-br from-primary to-primary-container text-on-primary shadow-md">
                  <span className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                    <Icon name="person" size="sm" filled className="text-on-primary" />
                  </span>
                  {displayName && (
                    <span className="hidden md:block text-sm font-bold truncate max-w-[140px]">
                      {displayName}
                    </span>
                  )}
                </div>
              )}
              <button
                onClick={() => run(logout)}
                disabled={isPending()}
                aria-label="Αποσύνδεση"
                className="hidden md:flex w-10 h-10 rounded-full items-center justify-center bg-tertiary text-white shadow-md hover:bg-tertiary/90 active:scale-95 transition-all disabled:opacity-60"
              >
                {isPending() ? <Spinner size="sm" /> : <Icon name="logout" size="sm" />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Menu Overlay */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-surface border-t border-outline-variant/20 px-5 py-4 space-y-2">
          {(!userType || userType === 'guest') && (
            <>
              <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors">
                <Icon name="home" className="text-primary" />
                <span className="font-medium">Αρχική</span>
              </Link>
              <Link href="/register-professional/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors">
                <Icon name="handyman" className="text-primary" />
                <span className="font-medium">Εγγραφή Επαγγελματία</span>
              </Link>
            </>
          )}
          {userType === 'client' && client && (
            <button onClick={() => { setMobileMenuOpen(false); clearFormData(); navigate(NEW_REQUEST) }} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors w-full">
              <Icon name="add_circle" className="text-primary" filled />
              <span className="font-medium">Νέο Αίτημα</span>
            </button>
          )}
          {userType === 'garage' && garage && (
            <Link href={`/garage-dashboard/${garage.id}/`} onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors">
              <Icon name="dashboard" className="text-primary" />
              <span className="font-medium">Πίνακας Συνεργείου</span>
            </Link>
          )}
          {userType === 'garage' && garage?.isActive && (
            <Link href={`/garage-dashboard/${garage.id}/?tab=payments`} onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors">
              <Icon name="receipt_long" className="text-primary" />
              <span className="font-medium">Πληρωμές</span>
            </Link>
          )}
          <Link href="/app/" onClick={() => setMobileMenuOpen(false)} className="browser-only flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors">
            <Icon name="install_mobile" className="text-primary" />
            <span className="font-medium">Η εφαρμογή NextService</span>
          </Link>
          {userType && userType !== 'guest' && (
            <button onClick={() => { logout(); setMobileMenuOpen(false) }} className="flex items-center gap-3 p-3 rounded-lg hover:bg-surface-container transition-colors w-full text-tertiary">
              <Icon name="logout" className="text-tertiary" />
              <span className="font-medium">Αποσύνδεση</span>
            </button>
          )}
        </div>
      )}
    </header>
  )
}
