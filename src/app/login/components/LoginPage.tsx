'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Icon from '@/components/ui/Icon'
import Spinner from '@/components/Spinner'
import { useToast } from '@/hooks/useToast'
import { useUser } from '@/contexts/UserContext'
import { useAuth } from '@/contexts/AuthContext'
import { styles } from '@/styles/styles'
import SegmentedControl from '@/components/SegmentedControl'
import { MIN_PASSWORD_LENGTH } from '@/utils/passwordPolicy'

/**
 * Into the account with a full page load, never a router push. The router keeps
 * what it prefetched while this tab was signed out: the sidebar, drawn from the
 * cached auth state of an expired session, prefetches the dashboard links, and
 * the middleware answers each with a redirect to /login. A push after signing in
 * replays that cached redirect without asking the server, and the user is left
 * on the login form with the signed-in chrome around it. A new document also
 * drops the realtime socket and alert counts built for the session before.
 */
function enterAccount(href: string) {
  window.location.assign(href)
}

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [userType, setUserType] = useState('client')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [showEmailHint, setShowEmailHint] = useState(false)

  const router = useRouter()
  const searchParams = useSearchParams()
  const { success, error } = useToast()
  const { refreshUser } = useUser()
  const { refreshClient, refreshGarage, userType: authUserType, client, garage, isLoading: authLoading, isVerified } = useAuth()

  // Where to land after signing in — set by the middleware when it intercepts a
  // protected page, and by the activation email's deep link. Only same-origin
  // paths inside the user's own area are honoured, so it can't be used as an
  // open redirect.
  const nextParam = searchParams.get('next')
  const destinationFor = useCallback((type: 'client' | 'garage', userId: string): string => {
    const fallback = type === 'garage' ? `/garage-dashboard/${userId}/` : `/requests/${userId}/`
    if (!nextParam || !nextParam.startsWith('/') || nextParam.startsWith('//')) return fallback
    // `/r/` is an SMS's short link to a request (src/app/r/[requestId]/route.ts).
    const allowed = type === 'garage'
      ? ['/garage-dashboard']
      : ['/requests', '/profile', '/r/']
    return allowed.some(prefix => nextParam.startsWith(prefix)) ? nextParam : fallback
  }, [nextParam])

  // If the user is already authenticated, bounce them to their home.
  // Without this, landing on /login (e.g. via browser back) shows the login
  // form alongside the logged-in chrome (sidebar/header).
  //
  // Gated on `isVerified`, not just `isLoading`: the auth cache hydrates
  // synchronously, so bouncing on it alone would fling someone whose cookie has
  // expired at a protected page, which the middleware sends straight back here —
  // a /login ↔ dashboard loop that only breaks when /api/auth/me finally lands.
  useEffect(() => {
    if (authLoading || !isVerified) return
    if (authUserType === 'garage' && garage) {
      window.location.replace(destinationFor('garage', garage.id))
    } else if (authUserType === 'client' && client) {
      window.location.replace(destinationFor('client', client.id))
    }
  }, [authLoading, isVerified, authUserType, client, garage, destinationFor])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!email.trim() || !password) {
      error('Σφάλμα', 'Συμπλήρωσε email και κωδικό')
      return
    }

    setIsLoading(true)

    try {
      const response = await fetch('/api/auth/login/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // `anyAccountType`: these credentials may open the other kind of
        // account than the switch says (a garage that left it on «Πελάτης»).
        // The answer's `userType` is the account that opened.
        body: JSON.stringify({ email: email.trim().toLowerCase(), password, userType, anyAccountType: true })
      })

      const data = await response.json()
      const openedType: string = data.userType === 'garage' || data.userType === 'client' ? data.userType : userType

      if (data.success && data.pendingValidation) {
        // Still under review — send them to the dashboard, which shows the
        // application status and flips to the real dashboard on approval.
        localStorage.removeItem('clientId')
        localStorage.setItem('garageId', data.user.id)
        await refreshGarage(data.user.id)
        enterAccount(destinationFor('garage', data.user.id))
        return
      }

      if (data.success && data.user) {
        const user = data.user
        setUserType(openedType)

        if (openedType === 'garage') {
          localStorage.removeItem('clientId')
          localStorage.setItem('garageId', user.id)
          success('Επιτυχής Σύνδεση', `Καλώς ήρθες, ${user.companyName}!`)
          await refreshGarage(user.id)
          enterAccount(destinationFor('garage', user.id))
          return
        } else {
          localStorage.removeItem('garageId')
          localStorage.setItem('clientId', user.id)
          success('Επιτυχής Σύνδεση', `Καλώς ήρθες, ${user.firstName}!`)
          await refreshClient(user.id)
          enterAccount(destinationFor('client', user.id))
          return
        }
      } else {
        error('Σφάλμα Σύνδεσης', data.error || 'Λάθος email ή κωδικός')
      }
    } catch {
      error('Σφάλμα Σύνδεσης', 'Δεν ήταν δυνατή η σύνδεση. Δοκίμασε ξανά.')
    }
    // Only a failure gets here: on success the button keeps spinning until the
    // account's page replaces this one.
    setIsLoading(false)
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!email.trim() || !password) {
      error('Σφάλμα', 'Συμπλήρωσε όλα τα πεδία')
      return
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      error('Σφάλμα', `Ο κωδικός πρέπει να έχει τουλάχιστον ${MIN_PASSWORD_LENGTH} χαρακτήρες`)
      return
    }

    if (password !== confirmPassword) {
      error('Σφάλμα', 'Οι κωδικοί δεν ταιριάζουν')
      return
    }

    if (!acceptedTerms) {
      error('Σφάλμα', 'Πρέπει να αποδεχτείς τους Όρους Χρήσης και την Πολιτική Απορρήτου')
      return
    }

    const normalizedEmail = email.trim().toLowerCase()

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      error('Σφάλμα', 'Βάλε ένα έγκυρο email')
      return
    }

    // Everything that can be judged from this screen must be judged HERE.
    // Garages continue to a second page to fill in company details, and any
    // failure discovered after that point costs them the whole form: they have
    // to come back, fix one field, and retype everything.
    setIsLoading(true)
    try {
      const check = await fetch('/api/auth/check-email/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, userType })
      })
      if (check.ok) {
        const { exists } = await check.json()
        if (exists) {
          error('Σφάλμα', 'Υπάρχει ήδη λογαριασμός με αυτό το email. Δοκίμασε να συνδεθείς.')
          return
        }
      }
    } catch {
      // A failed availability check shouldn't block signup — the server
      // rejects duplicates anyway. Fall through.
    } finally {
      setIsLoading(false)
    }

    if (userType === 'garage') {
      sessionStorage.setItem('garageRegEmail', normalizedEmail)
      sessionStorage.setItem('garageRegPassword', password)
      router.push('/register-professional/')
      return
    }

    setIsLoading(true)

    try {
      const response = await fetch('/api/auth/register/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          firstName: normalizedEmail.split('@')[0],
          acceptedTerms: true
        })
      })

      const data = await response.json()

      if (data.success) {
        localStorage.removeItem('garageId')
        localStorage.setItem('clientId', data.client.id)
        await refreshClient(data.client.id)
        await refreshUser(data.client.id)
        success('Επιτυχής Εγγραφή', 'Ο λογαριασμός σου δημιουργήθηκε!')
        enterAccount(`/requests/${data.client.id}/`)
        return
      } else {
        error('Σφάλμα Εγγραφής', data.error || 'Δεν ήταν δυνατή η εγγραφή')
      }
    } catch {
      error('Σφάλμα Εγγραφής', 'Δεν ήταν δυνατή η εγγραφή. Δοκίμασε ξανά.')
    }
    setIsLoading(false)
  }

  return (
    <div className="bg-surface flex items-start justify-center px-4 pt-2 md:pt-12 pb-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-3">
          <h1 className="text-xl font-black tracking-tight text-on-surface mb-0.5">
            {mode === 'login' ? 'Σύνδεση' : 'Εγγραφή'}
          </h1>
          <p className={styles.bodyText}>
            {mode === 'login' ? 'Βάλε τα στοιχεία σου' : 'Δημιούργησε τον λογαριασμό σου'}
          </p>
        </div>

        {/* Card */}
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-[0_4px_24px_rgba(27,28,28,0.04)] border border-outline-variant/10">
          <form onSubmit={mode === 'login' ? handleLogin : handleRegister} className="space-y-4">
            {/* User Type Switch */}
            <SegmentedControl
              options={[
                { value: 'client', label: 'Πελάτης' },
                { value: 'garage', label: 'Συνεργείο' }
              ]}
              value={userType}
              onChange={setUserType}
              variant="orange"
              className="max-w-xs mx-auto"
            />

            <div className="space-y-1.5">
              <label htmlFor="login-email" className={styles.labelUpper}>Email</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => {
                  const raw = e.target.value
                  const clean = raw.replace(/[^a-zA-Z0-9@._+\-]/g, '')
                  setEmail(clean)
                  setShowEmailHint(raw.length !== clean.length)
                }}
                placeholder="π.χ. example@email.com"
                required
                disabled={isLoading}
                className={styles.input}
              />
              {showEmailHint && (
                <p className="text-xs text-error mt-1 flex items-center gap-1">
                  <Icon name="keyboard" size="sm" /> Χρησιμοποίησε λατινικούς χαρακτήρες — γύρισε το πληκτρολόγιο σε Αγγλικά.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className={styles.labelUpper}>Κωδικός πρόσβασης</label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? `Τουλάχιστον ${MIN_PASSWORD_LENGTH} χαρακτήρες` : 'Βάλε τον κωδικό σου'}
                  required
                  disabled={isLoading}
                  className={`${styles.input} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Απόκρυψη κωδικού' : 'Εμφάνιση κωδικού'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  <Icon name={showPassword ? 'visibility_off' : 'visibility'} size="sm" />
                </button>
              </div>
              {mode === 'login' && userType === 'client' && (
                <p className="text-xs text-on-surface-variant">
                  Αν έκανες εγγραφή στέλνοντας αίτημα, ο κωδικός είναι το κινητό σου.
                </p>
              )}
              {mode === 'login' && (
                <div className="text-right">
                  <Link href="/forgot-password/" className={`${styles.linkStandalone} text-sm`}>
                    Ξέχασα τον κωδικό μου
                  </Link>
                </div>
              )}
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="login-confirm-password" className={styles.labelUpper}>Επιβεβαίωση κωδικού</label>
                <div className="relative">
                  <input
                    id="login-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Επανάλαβε τον κωδικό"
                    required
                    disabled={isLoading}
                    className={`${styles.input} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Απόκρυψη κωδικού' : 'Εμφάνιση κωδικού'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface transition-colors"
                  >
                    <Icon name={showConfirmPassword ? 'visibility_off' : 'visibility'} size="sm" />
                  </button>
                </div>
                {confirmPassword && password !== confirmPassword && (
                  <p className="text-xs text-error">Οι κωδικοί δεν ταιριάζουν</p>
                )}
              </div>
            )}

            {mode === 'register' && (
              <label className="flex items-start gap-2 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  required
                  className="mt-0.5 h-4 w-4 text-orange-600 border-gray-300 rounded focus:ring-orange-500"
                />
                <span className="text-xs text-on-surface-variant leading-snug">
                  Έχω διαβάσει και αποδέχομαι τους{' '}
                  <Link href="/terms/" target="_blank" className="text-primary underline">
                    Όρους Χρήσης
                  </Link>
                  {' '}και την{' '}
                  <Link href="/privacy/" target="_blank" className="text-primary underline">
                    Πολιτική Απορρήτου
                  </Link>
                  .
                </span>
              </label>
            )}

            <button
              type="submit"
              className={`${styles.btnPrimary} w-full justify-center text-base py-3 ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
              disabled={isLoading}
            >
              {isLoading
                ? <Spinner size="sm" />
                : <Icon name={mode === 'login' ? 'login' : 'person_add'} size="sm" />}
              {isLoading ? 'Περίμενε...' : (mode === 'login' ? 'Σύνδεση' : 'Εγγραφή')}
            </button>
          </form>

          <div className="mt-4 text-center">
            <button
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login')
                setPassword('')
                setConfirmPassword('')
              }}
              className={`${styles.linkStandalone} px-2`}
            >
              {mode === 'login' ? 'Δεν έχεις λογαριασμό; Κάνε εγγραφή' : 'Έχεις λογαριασμό; Συνδέσου'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
