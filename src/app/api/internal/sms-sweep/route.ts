import { NextRequest, NextResponse } from 'next/server'
import { jwtVerify } from 'jose'
import { sweepSms } from '@/utils/smsSweep'
import { withMetrics } from '@/utils/withMetrics'
import { STAGE } from '@/lib/site-url'
import { isSmsHour } from '@/lib/sms-plan'

/**
 * Sends the SMS that are due (src/utils/smsSweep.ts). Called every few minutes
 * by the `sms-sweeper` Lambda, with a one-minute token it signs with
 * REALTIME_JWT_SECRET, the key the stacks already share with the app. The
 * audience is its own: a browser's real-time token does not open this, nor
 * this one a channel.
 */
async function _POST(request: NextRequest) {
  const secret = process.env.REALTIME_JWT_SECRET
  const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!secret || !token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await jwtVerify(token, new TextEncoder().encode(secret), { audience: 'sms-sweep', algorithms: ['HS256'] })
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // A local server texts nobody, so it has nobody to let sleep.
  if (STAGE !== 'local' && !isSmsHour(new Date())) return NextResponse.json({ quiet: true })
  try {
    return NextResponse.json(await sweepSms())
  } catch (error) {
    console.error('SMS sweep error:', error)
    return NextResponse.json({ error: 'The SMS sweep failed' }, { status: 500 })
  }
}

export const POST = withMetrics(_POST)
