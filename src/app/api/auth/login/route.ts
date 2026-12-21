import { NextRequest, NextResponse } from 'next/server'
import { dynamoDB } from '@/utils/dynamoService'
import { QueryCommand } from '@aws-sdk/lib-dynamodb'
import { verifyAccountPassword } from '@/utils/passwordService'
import { logEvent } from '@/utils/eventLogger'
import { EventName } from '@/types/events'
import { signToken, setAuthCookie } from '@/utils/auth'
import { createRateLimiter } from '@/utils/rateLimit'
import { withMetrics } from '@/utils/withMetrics'
import { withFailureEvent } from '@/utils/failureEvents'
import { visitorKey } from '@/utils/visitorKey'
import { TABLES } from '@/lib/tables'

/** The fields this route reads off a Clients/Garages record. */
interface AuthUser {
  id: string
  email?: string
  passwordHash?: string
  isActive?: boolean
  companyName?: string
  mobile?: string
  address?: string
  tin?: string
  firstName?: string
  lastName?: string
  phoneNumber?: string
}

type AccountType = 'client' | 'garage'

const checkIPRate = createRateLimiter('login-ip', 10, 3600000)
const checkEmailRate = createRateLimiter('login-email', 5, 3600000)

async function _POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { email, password, userType: requestedType = 'client', anyAccountType } = body

    if (!email || typeof email !== 'string') {
      return NextResponse.json({ error: 'Το email είναι υποχρεωτικό' }, { status: 400 })
    }

    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: 'Ο κωδικός είναι υποχρεωτικός' }, { status: 400 })
    }

    if (requestedType !== 'client' && requestedType !== 'garage') {
      return NextResponse.json({ error: 'Μη έγκυρος τύπος λογαριασμού' }, { status: 400 })
    }

    const clientIP = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown'

    if (!checkIPRate(clientIP)) {
      return NextResponse.json({
        error: 'Πολλές προσπάθειες σύνδεσης. Δοκίμασε ξανά σε 1 ώρα.'
      }, { status: 429 })
    }

    if (!checkEmailRate(email)) {
      return NextResponse.json({
        error: 'Πολλές προσπάθειες για αυτό το email. Δοκίμασε ξανά σε 1 ώρα.'
      }, { status: 429 })
    }

    const normalizedEmail = email.trim().toLowerCase()

    // Both tables have an EmailIndex, so neither login path scans. A scan read
    // the whole table on every attempt, making cost and latency grow with
    // signups — and giving an unauthenticated caller a cheap way to burn read
    // capacity.
    const accountWithPassword = async (type: AccountType): Promise<AuthUser | null> => {
      const result = await dynamoDB.send(new QueryCommand({
        TableName: type === 'garage' ? TABLES.Garages : TABLES.Clients,
        IndexName: 'EmailIndex',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: { ':email': normalizedEmail },
        Limit: 1
      }))
      const found = result.Items?.[0] as AuthUser | undefined
      if (!found?.passwordHash) return null
      return (await verifyAccountPassword(password, found.passwordHash)) ? found : null
    }

    // The login page opens on «Πελάτης», and a garage that types its own email
    // and password without moving the switch was told they were wrong: its
    // account is in the other table. With `anyAccountType` the page asks for
    // whichever account these credentials open, the chosen kind first. The
    // password decides, exactly as before, so this says nothing about an email
    // that a second attempt on the other tab would not. Callers that can only
    // carry on as a client (the request form, the merge page) do not send it.
    let userType: AccountType = requestedType
    let user = await accountWithPassword(userType)
    if (!user && anyAccountType === true) {
      const otherType: AccountType = userType === 'garage' ? 'client' : 'garage'
      user = await accountWithPassword(otherType)
      if (user) userType = otherType
    }

    // One generic message for "no such account", "account has no password" and
    // "wrong password". Distinguishing them turns the login form into an
    // account-enumeration oracle: an attacker learns which email addresses are
    // registered just by submitting them. Same reason /api/auth/check-email no
    // longer returns anything but booleans.
    const invalidCredentials = NextResponse.json({
      success: false,
      error: 'Λάθος email ή κωδικός πρόσβασης'
    }, { status: 401 })

    if (!user) {
      return invalidCredentials
    }

    // Strip passwordHash from response
    if (userType === 'garage') {
      // Check if garage is validated/active
      if (!user.isActive) {
        await logEvent({
          eventName: EventName.GarageLoginPendingValidation,
          actorType: 'garage',
          actorId: user.id,
          garageId: user.id,
          source: 'api/auth/login'
        })
        const pendingToken = await signToken({ userId: user.id, userType: 'garage' })
        const pendingResponse = NextResponse.json({
          success: true,
          pendingValidation: true,
          userType,
          user: {
            id: user.id,
            companyName: user.companyName,
            email: user.email,
            isActive: false
          }
        })
        setAuthCookie(pendingResponse, pendingToken)
        return pendingResponse
      }

      await logEvent({
        eventName: EventName.GarageLogin,
        actorType: 'garage',
        actorId: user.id,
        garageId: user.id,
        source: 'api/auth/login'
      })

      const token = await signToken({ userId: user.id, userType: 'garage' })
      const response = NextResponse.json({
        success: true,
        userType,
        user: {
          id: user.id,
          companyName: user.companyName,
          email: user.email,
          mobile: user.mobile,
          address: user.address,
          tin: user.tin,
          isActive: user.isActive
        }
      })
      setAuthCookie(response, token)
      return response
    } else {
      await logEvent({
        eventName: EventName.ClientLogin,
        actorType: 'client',
        actorId: user.id,
        clientId: user.id,
        source: 'api/auth/login'
      })

      const token = await signToken({ userId: user.id, userType: 'client' })
      const response = NextResponse.json({
        success: true,
        userType,
        user: {
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          phoneNumber: user.phoneNumber
        }
      })
      setAuthCookie(response, token)
      return response
    }
  } catch (error) {
    console.error('Login error:', error)
    return NextResponse.json({ error: 'Σφάλμα κατά τη σύνδεση' }, { status: 500 })
  }
}

// A refused sign-in, with where it was tried from and what the page said. Never the
// email or password typed; the daily visitor key ties it to the rest of the visit.
export const POST = withMetrics(withFailureEvent(EventName.LoginFailed, _POST, (request, _context, body) => ({
  actorType: body?.userType === 'garage' ? 'garage' : 'client',
  visitId: visitorKey(request),
  source: 'api/auth/login',
  metadata: {
    userType: body?.userType === 'garage' ? 'garage' : 'client',
    anyAccountType: body?.anyAccountType === true || undefined,
  },
})))
