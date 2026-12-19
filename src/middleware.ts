import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify, SignJWT } from 'jose'
import { verifyAdminToken, ADMIN_COOKIE } from '@/utils/adminAuth'
import { APP_SESSION_EXPIRY, APP_SESSION_MAX_AGE_SEC } from '@/utils/auth'

const TOKEN_COOKIE_NAME = 'auth-token'
const SESSION_EXPIRY = process.env.SESSION_EXPIRY || '2d'
const SESSION_MAX_AGE_SEC = (() => {
  const m = SESSION_EXPIRY.match(/^(\d+)([smhd])$/)
  if (!m) return 2 * 24 * 60 * 60
  const n = parseInt(m[1], 10)
  const mult = { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as 's' | 'm' | 'h' | 'd']
  return n * mult
})()

/**
 * A session token is re-issued only once it is this old — at most an hour,
 * and at most half the session for a short SESSION_EXPIRY.
 *
 * Re-issuing on every request used to put a Set-Cookie on every response, and
 * one of those can land after a newer cookie and overwrite it. That is exactly
 * what a guest merge produced: a notifications poll still in flight from the
 * guest tab came back with a refreshed GUEST cookie after the merge had set the
 * account's, and the user was bounced to the login page. With the threshold a
 * response carries a cookie about once an hour per session instead of every
 * 30s, so that overwrite needs the one hourly refresh to be in flight at the
 * very moment of the merge.
 *
 * Sliding still holds: an active user's cookie never has less than
 * SESSION_EXPIRY minus this left, so idling out still takes ~SESSION_EXPIRY.
 */
const REFRESH_AFTER_SEC = Math.min(60 * 60, Math.floor(SESSION_MAX_AGE_SEC / 2))

function isDueForRefresh(issuedAt: unknown): boolean {
  // A token without `iat` predates this check; refresh it once to get one.
  if (typeof issuedAt !== 'number') return true
  return Math.floor(Date.now() / 1000) - issuedAt >= REFRESH_AFTER_SEC
}

function getSecret(): Uint8Array {
  const key = process.env.JWT_SECRET
  if (!key) {
    throw new Error('JWT_SECRET env var is not set — refusing to verify tokens')
  }
  return new TextEncoder().encode(key)
}

// Routes that don't require authentication
const PUBLIC_API_ROUTES = [
  '/api/auth/',
  '/api/webhooks/',
  // Called by our own Lambdas, with a token each route checks for itself.
  '/api/internal/',
  '/api/price-estimation',
  '/api/service-request',
  '/api/hot-deals',
  '/api/track',
]

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_API_ROUTES.some(route => pathname.startsWith(route))
}

// Pages that require a signed-in user of a specific type. Guarded server-side so
// the decision comes from the httpOnly cookie and nothing else — a cached
// identity in localStorage must never be enough to open one of these. Keep in
// sync with the `matcher` at the bottom of this file.
const PROTECTED_PAGES: { prefix: string; userType: 'client' | 'garage' }[] = [
  { prefix: '/garage-dashboard', userType: 'garage' },
  { prefix: '/requests', userType: 'client' },
  { prefix: '/profile', userType: 'client' },
]

function matchProtectedPage(pathname: string) {
  return PROTECTED_PAGES.find(
    p => pathname === p.prefix || pathname.startsWith(p.prefix + '/')
  )
}

/** Where a signed-in user belongs when they land somewhere that isn't theirs. */
function homeFor(userType: string, userId: string): string {
  return userType === 'garage'
    ? `/garage-dashboard/${userId}/`
    : `/requests/${userId}/`
}

/** `app`: a session of the installed app keeps its longer window (APP_SESSION_EXPIRY). */
async function issueRefreshedToken(userId: string, userType: string, app: boolean): Promise<string> {
  return new SignJWT(app ? { userId, userType, app: true } : { userId, userType })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(app ? APP_SESSION_EXPIRY : SESSION_EXPIRY)
    .sign(getSecret())
}

function applySlidingCookie(response: NextResponse, token: string, app: boolean): void {
  response.cookies.set(TOKEN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: app ? APP_SESSION_MAX_AGE_SEC : SESSION_MAX_AGE_SEC,
  })
}

/**
 * Identity headers are minted here and nowhere else.
 *
 * `requireAuth`/`getAuth` downstream read `x-user-id` and `x-user-type` and trust them
 * completely — which is correct only if a caller can never set them. The public-route
 * branch below forwards the request untouched when there is no cookie, so before this
 * existed a plain `curl -H "x-user-id: client-<someone>" /api/service-request` created a
 * service request inside that person's account with no credential at all. Anything
 * arriving from outside is stripped first; the verified values are set afterwards.
 */
function withoutClientIdentity(request: NextRequest): Headers {
  const headers = new Headers(request.headers)
  headers.delete('x-user-id')
  headers.delete('x-user-type')
  headers.delete('x-admin-id')
  headers.delete('x-admin-email')
  headers.delete('x-admin-role')
  return headers
}

/**
 * Pages take GET and HEAD only. The app has no Server Actions, so anything
 * else sent to a page is someone feeding Next's action decoder — the code
 * React2Shell (CVE-2025-55182) ran attacker code through in production in
 * November 2026, and scanners still POST to `/` every few days. Refused here,
 * before Next reads a byte of the body. The `matcher` entries with `has` send
 * such requests through the middleware whatever page they aim at.
 */
function isPagePost(request: NextRequest): boolean {
  return request.method !== 'GET' && request.method !== 'HEAD'
    && !request.nextUrl.pathname.startsWith('/api/')
}

/**
 * The bare domain only sends people on to www, path and query kept, as Pointer's
 * old WordPress did before the apex moved to Amplify. Next's own redirects run
 * first, so an old URL may take one more hop there before this one.
 *
 * Mail is still hosted at Pointer, and Plesk's Let's Encrypt certificate for
 * mail/webmail also names the bare domain. Plesk serves every ACME token from
 * one shared folder on any name that reaches the server, and Let's Encrypt
 * follows redirects, so a token asked of the bare domain is sent to the mail
 * server: the certificate keeps renewing by itself. Only the bare domain's
 * tokens go there; www's stay ours.
 */
const APEX_HOST = 'nextservice.gr'
const CANONICAL_ORIGIN = 'https://www.nextservice.gr'
const MAIL_SERVER_ORIGIN = 'http://mail.nextservice.gr'
const ACME_CHALLENGE = '/.well-known/acme-challenge/'

function apexRedirect(request: NextRequest): NextResponse | null {
  // The Host header, as the matcher reads it: `next dev` builds the request's
  // URL from its own hostname (localhost) whatever name was asked for.
  const host = (request.headers.get('host') ?? request.nextUrl.host).split(':')[0].toLowerCase()
  if (host !== APEX_HOST) return null
  const { pathname, search } = request.nextUrl
  if (pathname.startsWith(ACME_CHALLENGE)) {
    return NextResponse.redirect(`${MAIL_SERVER_ORIGIN}${pathname}`, 302)
  }
  return NextResponse.redirect(`${CANONICAL_ORIGIN}${pathname}${search}`, 308)
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  const toCanonicalHost = apexRedirect(request)
  if (toCanonicalHost) return toCanonicalHost

  if (isPagePost(request)) {
    return new NextResponse(null, { status: 404 })
  }

  // ── Admin section ────────────────────────────────────────
  // Admin pages and admin API have their own auth system (separate JWT cookie).
  // Handled completely independently from the client/garage auth below.
  const isAdminPage = pathname.startsWith('/admin')
  const isAdminApi = pathname.startsWith('/api/admin')

  if (isAdminPage || isAdminApi) {
    // Public admin routes — login page and login API (match both with and
    // without trailing slash since trailingSlash: true is enabled in next.config)
    const normalized = pathname.replace(/\/$/, '')
    if (normalized === '/admin/login' || normalized === '/api/admin/auth/login') {
      return NextResponse.next({ request: { headers: withoutClientIdentity(request) } })
    }

    const adminToken = request.cookies.get(ADMIN_COOKIE)?.value
    // Back to the page asked for after signing in — an emailed request link
    // otherwise lands on the dashboard once the 8h session has run out.
    const adminLoginUrl = new URL('/admin/login/', request.url)
    adminLoginUrl.searchParams.set('next', pathname + request.nextUrl.search)

    if (!adminToken) {
      if (isAdminApi) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      return NextResponse.redirect(adminLoginUrl)
    }

    const admin = await verifyAdminToken(adminToken)
    if (!admin) {
      if (isAdminApi) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      return NextResponse.redirect(adminLoginUrl)
    }

    const adminHeaders = withoutClientIdentity(request)
    adminHeaders.set('x-admin-id', admin.adminId)
    adminHeaders.set('x-admin-email', admin.email)
    adminHeaders.set('x-admin-role', admin.role)

    return NextResponse.next({ request: { headers: adminHeaders } })
  }

  // ── Protected pages (client + garage) ────────────────────
  // The cookie is the only source of truth. The client-side guard this replaces
  // trusted a stale localStorage cache, which both bounced freshly-approved
  // garages into a /login ↔ dashboard redirect loop and — on a browser someone
  // forgot to sign out of — rendered the previous user's area for whoever came
  // next. `isActive` is deliberately NOT checked here: that would cost a
  // DynamoDB read on every page view; the dashboard renders the status panel.
  const protectedPage = matchProtectedPage(pathname)
  if (protectedPage) {
    const token = request.cookies.get(TOKEN_COOKIE_NAME)?.value
    const loginUrl = new URL('/login/', request.url)
    loginUrl.searchParams.set('next', pathname)

    if (!token) {
      return NextResponse.redirect(loginUrl)
    }

    try {
      const { payload } = await jwtVerify(token, getSecret())
      const userId = payload.userId as string
      const userType = payload.userType as string

      if (!userId || !userType) {
        return NextResponse.redirect(loginUrl)
      }

      // Signed in, but as the other kind of user — send them to their own area
      // rather than to a login form they don't actually need.
      if (userType !== protectedPage.userType) {
        return NextResponse.redirect(new URL(homeFor(userType, userId), request.url))
      }

      // The id in the URL is part of the identity: /requests/<someone-else>/…
      // must never render. The APIs behind it already answer 403, but that only
      // produced an empty broken page instead of an honest redirect.
      const ownerId = pathname.split('/')[2]
      if (
        ownerId &&
        ownerId !== userId &&
        (ownerId.startsWith('client-') || ownerId.startsWith('garage-'))
      ) {
        return NextResponse.redirect(new URL(homeFor(userType, userId), request.url))
      }

      const response = NextResponse.next()
      // Sliding session on page views too, so someone browsing their own area
      // never expires mid-session.
      if (isDueForRefresh(payload.iat)) {
        applySlidingCookie(response, await issueRefreshedToken(userId, userType, payload.app === true), payload.app === true)
      }
      return response
    } catch {
      return NextResponse.redirect(loginUrl)
    }
  }

  // Only protect API routes
  if (!pathname.startsWith('/api/')) {
    return NextResponse.next()
  }

  // Auth routes (login/logout/me) manage the cookie themselves — never refresh here,
  // otherwise logout could race with a sliding refresh.
  const isAuthRoute = pathname.startsWith('/api/auth/')

  // Public routes: don't require auth but still extract identity if token exists
  if (isPublicRoute(pathname)) {
    const token = request.cookies.get(TOKEN_COOKIE_NAME)?.value
    if (token) {
      try {
        const { payload } = await jwtVerify(token, getSecret())
        const userId = payload.userId as string
        const userType = payload.userType as string
        if (userId && userType) {
          const requestHeaders = withoutClientIdentity(request)
          requestHeaders.set('x-user-id', userId)
          requestHeaders.set('x-user-type', userType)
          const response = NextResponse.next({ request: { headers: requestHeaders } })
          if (!isAuthRoute && isDueForRefresh(payload.iat)) {
            applySlidingCookie(response, await issueRefreshedToken(userId, userType, payload.app === true), payload.app === true)
          }
          return response
        }
      } catch {
        // Token invalid/expired — proceed as unauthenticated
      }
    }
    // No usable cookie: the caller is anonymous, and must reach the route that way.
    return NextResponse.next({ request: { headers: withoutClientIdentity(request) } })
  }

  // Allow GET on garage profile (public data) and photo routes.
  // Use garage- prefix to avoid matching sub-routes like /api/garage/available-requests.
  // Trailing slash is optional because next.config has trailingSlash: true.
  if (
    (pathname.match(/^\/api\/garage\/garage-[^/]+\/?$/) && request.method === 'GET') ||
    pathname.startsWith('/api/photos/')
  ) {
    return NextResponse.next({ request: { headers: withoutClientIdentity(request) } })
  }

  // Verify JWT token
  const token = request.cookies.get(TOKEN_COOKIE_NAME)?.value

  if (!token) {
    return NextResponse.json(
      { error: 'Απαιτείται σύνδεση' },
      { status: 401 }
    )
  }

  try {
    const { payload } = await jwtVerify(token, getSecret())
    const userId = payload.userId as string
    const userType = payload.userType as string

    if (!userId || !userType) {
      return NextResponse.json(
        { error: 'Μη έγκυρο token' },
        { status: 401 }
      )
    }

    // Inject verified identity into request headers for downstream routes
    const requestHeaders = withoutClientIdentity(request)
    requestHeaders.set('x-user-id', userId)
    requestHeaders.set('x-user-type', userType)

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    })

    // Sliding session, re-issued at most hourly (see REFRESH_AFTER_SEC).
    if (isDueForRefresh(payload.iat)) {
      applySlidingCookie(response, await issueRefreshedToken(userId, userType, payload.app === true), payload.app === true)
    }

    return response
  } catch {
    return NextResponse.json(
      { error: 'Μη έγκυρο ή ληγμένο token' },
      { status: 401 }
    )
  }
}

export const config = {
  matcher: [
    '/api/:path*',
    '/admin/:path*',
    // Mirrors PROTECTED_PAGES above — a prefix listed there but missing here is
    // simply not guarded, so the two lists have to move together.
    '/garage-dashboard/:path*',
    '/requests/:path*',
    '/profile/:path*',
    // A request Next would take for a Server Action, to any page: the header
    // of a fetch action, or the body type of a form action (see isPagePost).
    { source: '/((?!api/|_next/).*)', has: [{ type: 'header', key: 'next-action' }] },
    {
      source: '/((?!api/|_next/).*)',
      has: [{ type: 'header', key: 'content-type', value: '(multipart/form-data|application/x-www-form-urlencoded).*' }],
    },
    // Everything asked of the bare domain (see apexRedirect).
    { source: '/:path*', has: [{ type: 'host', value: 'nextservice\\.gr' }] },
  ],
}
