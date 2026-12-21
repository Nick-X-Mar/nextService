import { execFile } from 'child_process'
import { promisify } from 'util'
import { test, expect, type APIRequestContext } from '@playwright/test'
import { cookie, eventsAbout, loginAdmin, newClient, newGarage, newRequest } from './E-helpers'
import { setClientFields } from './b-helpers'
import { putEvent, putSmsLink } from './dynamo-helpers'
import { smsParts, toBulkGateNumber } from '../src/lib/bulkgate'
import { smsCreditLevel } from '../src/lib/sms-credit'
import { isSmsHour, mayTextClient, planSms, type PlanGarage, type PlanMessage, type PlanOffer, type PlanRequest } from '../src/lib/sms-plan'
import { SMS_KINDS, smsLink, smsText } from '../src/lib/sms-texts'

/**
 * SMS: whom we text and when (src/lib/sms-plan.ts), the sweep that sends them
 * (src/utils/smsSweep.ts), the link each carries (/r/<code>/), and the admin's
 * view of them (/admin/sms/).
 *
 * A local server never sends one: each is logged as `skipped`, reason `local`.
 * Real delivery is checked with scripts/send-test-sms.ts.
 */

const MOBILE = '+306900000001'

async function clientWithMobile(request: APIRequestContext, prefix: string) {
  const client = await newClient(request, prefix)
  await setClientFields(client.clientId, { phoneNumber: MOBILE })
  return client
}

test.describe('Whom we text, and when', () => {
  const now = new Date('2026-12-21T10:00:00Z')
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  const MINUTES = 1 / 60
  const shops: PlanGarage[] = [
    { id: 'mechanic', businessTypes: ['mechanic'] },
    { id: 'painter', businessTypes: ['bodywork'] },
    { id: 'both', businessTypes: ['mechanic', 'bodywork'] },
    { id: 'tyres', businessTypes: ['tyres'] },
  ]
  function due({ offers = [], messages = [], garages = [], declined = [], ...request }: Partial<PlanRequest> & {
    offers?: PlanOffer[]; messages?: PlanMessage[]; garages?: PlanGarage[]; declined?: string[]
  }) {
    return planSms({
      request: { id: 'sr-1', clientId: 'client', category: 'symplektis', status: 'pending', createdAt: ago(1), ...request },
      offers, messages, garages, declinedBy: new Set(declined), now,
    }).map((sms) => `${sms.kind} ${sms.to.id}`)
  }
  const offer = (garageId: string, hours: number): PlanOffer => ({ garageId, createdAt: ago(hours), status: 'pending' })
  const says = (senderType: string, garageId: string, hours: number): PlanMessage => ({ senderType, garageId, timestamp: ago(hours) })

  test('a new request goes to the shops that do the job: paint to the painters, the rest to the mechanics', () => {
    const to = (category: string) => due({ category, garages: shops })
    expect(to('symplektis')).toEqual(['new_request mechanic', 'new_request both'])
    expect(to('oliki-vafi')).toEqual(['new_request painter', 'new_request both'])
    expect(to('meriki-vafi')).toEqual(['new_request painter', 'new_request both'])
    // What the client wrote in their own words is for the mechanics only.
    expect(to('other')).toEqual(['new_request mechanic', 'new_request both'])
  })

  test('not to a garage that declined, quoted or already wrote to the client', () => {
    expect(due({ garages: shops, declined: ['mechanic'] })).toEqual(['new_request both'])
    expect(due({ garages: shops, offers: [offer('mechanic', 0.5)], clientOffersSeenAt: ago(0.1) })).toEqual(['new_request both'])
    expect(due({ garages: shops, messages: [says('garage', 'both', 0.1)] })).toEqual(['new_request mechanic'])
  })

  test('a day without any offer texts the same shops once more, for every kind of job', () => {
    expect(due({ createdAt: ago(25), garages: shops })).toEqual(['no_offers mechanic', 'no_offers both'])
    expect(due({ createdAt: ago(25), garages: shops, category: 'meriki-vafi' })).toEqual(['no_offers painter', 'no_offers both'])
    expect(due({ createdAt: ago(25), garages: shops, offers: [offer('both', 2)], clientOffersSeenAt: ago(1) })).toEqual([])
    expect(due({ createdAt: ago(100), garages: shops })).toEqual([])
  })

  test('every offer texts the client, unless one they were told of is still unopened', () => {
    const plan = (seen: string | undefined, ...offers: PlanOffer[]) => planSms({
      request: { id: 'sr-1', clientId: 'client', status: 'pending', createdAt: ago(5), clientOffersSeenAt: seen },
      offers, messages: [], garages: [], declinedBy: new Set(), now,
    })
    const [first] = plan(undefined, offer('a', 3))
    expect(first.kind).toBe('offer')
    // The same SMS again, which the sweep does not send twice.
    expect(plan(undefined, offer('a', 3), offer('b', 1))[0].key).toBe(first.key)
    // They opened the request: nothing new, then a new one is a new SMS.
    expect(plan(ago(2), offer('a', 3))).toEqual([])
    const [next] = plan(ago(2), offer('a', 3), offer('b', 1))
    expect(next.kind).toBe('offer')
    expect(next.key).not.toBe(first.key)
  })

  test('a message waits 15 minutes before it becomes an SMS, to whichever side it waits on', () => {
    expect(due({ messages: [says('garage', 'mechanic', 10 * MINUTES)] })).toEqual([])
    expect(due({ messages: [says('garage', 'mechanic', 16 * MINUTES)] })).toEqual(['chat_client client'])
    // Read is enough for the client; the garage has to answer.
    expect(due({ messages: [says('garage', 'mechanic', 1)], clientReadAt: { mechanic: ago(0.5) } })).toEqual([])
    const asked = [says('garage', 'mechanic', 2), says('client', 'mechanic', 1)]
    expect(due({ messages: asked, garages: [shops[0]] })).toEqual(['chat_garage mechanic'])
    expect(due({ messages: [...asked, says('garage', 'mechanic', 0.1)], garages: [shops[0]] })).toEqual([])
  })

  test('the next-day reminder is for those who did nothing', () => {
    const waiting = { createdAt: ago(40), offers: [offer('mechanic', 30)], clientOffersSeenAt: ago(29) }
    expect(due(waiting)).toEqual(['offer_reminder client'])
    expect(due({ ...waiting, messages: [says('client', 'mechanic', 28), says('garage', 'mechanic', 27)], clientReadAt: { mechanic: ago(26) } })).toEqual([])
    expect(due({ ...waiting, offers: [offer('mechanic', 10)], clientOffersSeenAt: ago(9) })).toEqual([])
    expect(due({ ...waiting, offers: [offer('mechanic', 80)] })).toEqual([])
  })

  test('a booked or cancelled request texts nobody, and last week\'s news is never sent', () => {
    for (const status of ['appointment', 'completed', 'cancelled']) {
      expect(due({ status, garages: shops, offers: [offer('mechanic', 1)], messages: [says('garage', 'mechanic', 1)] })).toEqual([])
    }
    expect(due({ createdAt: ago(200), garages: shops, offers: [offer('mechanic', 170)], messages: [says('garage', 'both', 160), says('client', 'mechanic', 150)] })).toEqual([])
  })

  test('only between 09:00 and 21:00 in Athens, two a day and an hour apart for a client', () => {
    // Winter is UTC+2, summer UTC+3.
    expect(isSmsHour(new Date('2026-12-21T06:59:00Z'))).toBe(false)
    expect(isSmsHour(new Date('2026-12-21T07:00:00Z'))).toBe(true)
    expect(isSmsHour(new Date('2026-12-21T18:59:00Z'))).toBe(true)
    expect(isSmsHour(new Date('2026-12-21T19:00:00Z'))).toBe(false)
    expect(isSmsHour(new Date('2026-07-01T06:00:00Z'))).toBe(true)
    expect(isSmsHour(new Date('2026-07-01T18:00:00Z'))).toBe(false)

    expect(mayTextClient([], now)).toBe(true)
    expect(mayTextClient([ago(0.5)], now)).toBe(false)
    expect(mayTextClient([ago(1.1)], now)).toBe(true)
    expect(mayTextClient([ago(3), ago(2)], now)).toBe(false)
  })
})

test.describe('The sweep', () => {
  test('sends each SMS once, whoever else runs at the same moment', async () => {
    const { stdout } = await promisify(execFile)('npx', ['tsx', 'e2e/sms-sweep.runner.ts'], {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DYNAMODB_ENDPOINT: process.env.DYNAMODB_ENDPOINT || 'http://localhost:8000',
        TABLE_PREFIX: `sms-e2e-${Date.now()}-`,
      },
    })
    const { steps, links, events } = JSON.parse(stdout.split('RESULT')[1])
    const garages = ['new_request sr-clutch mechanic-1', 'new_request sr-clutch mechanic-2']
    const told = 'offer sr-clutch client-1'

    expect(steps.filed.all).toEqual(garages)
    expect(steps.again.due).toBe(0)
    expect(steps.offered).toEqual({ sent: 1, all: [...garages, told] })
    expect(steps['second offer, first unopened'].due).toBe(0)
    expect(steps['third offer, others opened, within the hour']).toMatchObject({ due: 1, held: 1 })
    expect(steps['third offer, an hour later'].all).toEqual([...garages, told, told])
    expect(steps['client asked'].all).toContain('chat_garage sr-clutch mechanic-1')

    // Only a client's link signs in.
    expect(links).toContainEqual({ path: '/requests/client-1/details/sr-clutch/', signsIn: true })
    expect(links).toContainEqual({ path: '/garage-dashboard/mechanic-1/offers/sr-clutch/', signsIn: false })
    expect(links).toContainEqual({ path: '/garage-dashboard/mechanic-1/chat/sr-clutch/', signsIn: false })
    // A landline gets none.
    expect(events).toContainEqual({ kind: 'new_request', to: 'mechanic-2', outcome: 'skipped', reason: 'no_number' })
  })

  test('is started by our Lambda only', async ({ request }) => {
    const sweep = (authorization?: string) =>
      request.post('/api/internal/sms-sweep/', { headers: { Cookie: '', ...(authorization ? { Authorization: authorization } : {}) } })
    expect((await sweep()).status()).toBe(401)
    expect((await sweep('Bearer nonsense')).status()).toBe(401)
    // A browser's real-time token is signed with the same key, for something else.
    const client = await newClient(request, 'sms-sweep')
    const { token } = await (await request.get('/api/realtime/token/', { headers: cookie(client.token) })).json()
    expect(token).toBeTruthy()
    expect((await sweep(`Bearer ${token}`)).status()).toBe(401)
  })
})

test.describe("An SMS's link", () => {
  test('signs its client in for a week, with no password', async ({ page, request }) => {
    const client = await clientWithMobile(request, 'sms-link')
    const requestId = await newRequest(request, client)
    const target = { userType: 'client', userId: client.clientId, requestId, path: `/requests/${client.clientId}/details/${requestId}/` } as const
    await page.goto(`/r/${await putSmsLink(target, 1)}/`)
    await page.waitForURL(`**${target.path}?from=sms`)
    expect((await (await page.request.get('/api/auth/me/')).json()).user.id).toBe(client.clientId)
    await expect(page.getByText('E2E chat/alerts').first()).toBeVisible()

    // The tap is on the request's timeline, and the page it opened says an SMS brought it.
    await expect.poll(async () => (await eventsAbout(requestId, 'sms_link_opened')).map((e) => (e.metadata as { outcome: string }).outcome))
      .toEqual(['signed_in'])
    await expect.poll(async () => (await eventsAbout(requestId, 'sms_link_opened'))[0]?.clientId).toBe(client.clientId)
  })

  test('goes through the login page after that week, and always for a garage', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-old')
    const requestId = await newRequest(request, client)
    const open = async (token: string, headers: Record<string, string> = { Cookie: '' }) =>
      (await request.get(`/r/${token}/`, { maxRedirects: 0, headers })).headers()['location']

    const path = `/requests/${client.clientId}/details/${requestId}/`
    const old = await putSmsLink({ userType: 'client', userId: client.clientId, requestId, path }, -1)
    expect(await open(old)).toBe(`/login/?next=${encodeURIComponent(`/r/${old}/`)}`)
    expect(await open(old, cookie(client.token))).toBe(`${path}?from=sms`)

    const garage = await newGarage(request, { prefix: 'sms-garage' })
    const offers = `/garage-dashboard/${garage.id}/offers/${requestId}/`
    const work = await putSmsLink({ userType: 'garage', userId: garage.id, requestId, path: offers })
    expect(await open(work)).toBe(`/login/?next=${encodeURIComponent(`/r/${work}/`)}`)
    expect(await open(work, cookie(garage.token))).toBe(`${offers}?from=sms`)

    const outcomes = (await eventsAbout(requestId, 'sms_link_opened'))
      .map((e) => `${e.actorType}:${(e.metadata as { outcome: string }).outcome}`).sort()
    expect(outcomes).toEqual(['client:login', 'client:signed_in_already', 'garage:login', 'garage:signed_in_already'])

    // A messaging app drawing the link's preview opens it too, and says so.
    const preview = (e: Record<string, unknown>) => (e.metadata as { preview: boolean }).preview
    expect((await eventsAbout(requestId, 'sms_link_opened')).filter(preview)).toHaveLength(0)
    await open(old, { Cookie: '', 'User-Agent': 'WhatsApp/2.23.20 A' })
    expect((await eventsAbout(requestId, 'sms_link_opened')).filter(preview)).toHaveLength(1)
  })

  test('never replaces another session, and opens nothing once the request is not theirs', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-owner')
    const stranger = await newClient(request, 'sms-stranger')
    const requestId = await newRequest(request, client)
    const token = await putSmsLink({ userType: 'client', userId: client.clientId, requestId, path: '/x/' }, 1)
    const asStranger = await request.get(`/r/${token}/`, { maxRedirects: 0, headers: cookie(stranger.token) })
    expect(asStranger.headers()['location']).toBe('/app/open/')
    expect(asStranger.headers()['set-cookie'] ?? '').not.toContain('auth-token')

    const taken = await putSmsLink({ userType: 'client', userId: stranger.clientId, requestId, path: '/x/' }, 1)
    const notTheirs = await request.get(`/r/${taken}/`, { maxRedirects: 0, headers: { Cookie: '' } })
    expect(notTheirs.headers()['location']).toContain('/login/')
    expect(notTheirs.headers()['set-cookie'] ?? '').not.toContain('auth-token')

    const unknown = await request.get('/r/0000000000/', { maxRedirects: 0, headers: { Cookie: '' } })
    expect(unknown.headers()['location']).toBe('/login/')
  })
})

test.describe('What an SMS costs', () => {
  test('each one is a single SMS, link included', () => {
    const link = smsLink('0123456789', 'https://www.nextservice.gr')
    expect(link).toBe('https://nextservice.gr/r/0123456789/')
    for (const kind of SMS_KINDS) for (const offers of [1, 2, 99]) {
      const text = smsText(kind, link, offers)
      expect(text.length, text).toBeLessThanOrEqual(70)
      expect(smsParts(text)).toBe(1)
    }
    // Staging's long address is left out, so that a test costs one as well.
    expect(smsLink('0123456789', 'https://dev.d3ku6yajf4j6y8.amplifyapp.com')).toBe('/r/0123456789/')
    expect(smsParts('α'.repeat(70))).toBe(1)
    expect(smsParts('α'.repeat(71))).toBe(2)
    expect(smsParts('α'.repeat(135))).toBe(3)
  })

  test('a mobile is understood however it was stored, and a landline is left alone', () => {
    for (const stored of ['+306900000001', '6900000001', '690 000 0001', '00306900000001', '306900000001']) {
      expect(toBulkGateNumber(stored), stored).toBe('306900000001')
    }
    for (const stored of ['2100000000', '+302100000000', '690000', '']) expect(toBulkGateNumber(stored), stored).toBeNull()
  })

  test('the admin is told under 5€, under 1€ and when no SMS is left', () => {
    // A credit is one SMS, 0.04€: 5€ is 125 of them, 1€ is 25.
    expect(smsCreditLevel(125)).toBe('ok')
    expect(smsCreditLevel(124)).toBe('low')
    expect(smsCreditLevel(25)).toBe('low')
    expect(smsCreditLevel(24)).toBe('critical')
    expect(smsCreditLevel(1)).toBe('critical')
    expect(smsCreditLevel(0.9)).toBe('empty')
    expect(smsCreditLevel(0)).toBe('empty')
  })
})

test.describe("The admin's SMS page", () => {
  /** An SMS that BulkGate took, as sendSms() logs it: a local server never gets that far. */
  async function sentSms(clientId: string, parts = 1) {
    const smsId = `sms-e2e${Date.now()}${Math.floor(Math.random() * 1e6)}`
    await putEvent({ eventName: 'sms_sent', clientId, metadata: { kind: 'offer', outcome: 'sent', smsId, parts } })
    return smsId
  }

  async function report(request: APIRequestContext, admin: string) {
    const resp = await request.get('/api/admin/sms/', { headers: { Cookie: admin } })
    expect(resp.status()).toBe(200)
    return resp.json()
  }

  test('is for the admin only, and so is the address of the delivery reports', async ({ request }) => {
    expect((await request.get('/api/admin/sms/', { headers: { Cookie: '' } })).status()).toBe(401)
    const guessed = await request.get(`/api/webhooks/bulkgate/${'0'.repeat(40)}/?status=1&smsID=sms-x&price=1`)
    expect(guessed.status()).toBe(404)
  })

  test("shows each SMS with BulkGate's word on it and what it cost", async ({ request }) => {
    const admin = await loginAdmin(request)
    const client = await clientWithMobile(request, 'sms-report')
    const smsId = await sentSms(client.clientId, 2)
    const row = async () => (await report(request, admin)).items
      .find((i: { to: { id: string } | null }) => i.to?.id === client.clientId)

    // Taken, nothing reported yet: one credit a part.
    expect(await row()).toMatchObject({ status: 'sent', credits: 2, to: { type: 'client', phone: MOBILE } })

    const hook = new URL((await report(request, admin)).deliveryReports.url).pathname
    const tell = async (query: string) => {
      const resp = await request.get(`${hook}?${query}`)
      expect(resp.status()).toBe(200)
    }
    await tell('') // BulkGate's own check that the address answers
    await tell(`status=2&smsID=${smsId}_1&price=1.1`)
    expect((await row()).status).toBe('queued')
    await tell(`status=1&smsID=${smsId}_1&price=1.1`)
    await tell(`status=1&smsID=${smsId}_2&price=1.1`)
    expect(await row()).toMatchObject({ status: 'delivered', credits: 2.2 })
    await tell(`status=3&smsID=${smsId}_2&price=1.1`)
    expect((await row()).status).toBe('undelivered')
  })

  test('opens from the menu, and reads on a phone', async ({ page, request }) => {
    const admin = await loginAdmin(request)
    const client = await clientWithMobile(request, 'sms-page')
    await sentSms(client.clientId)
    await page.context().addCookies([{ name: 'ns-admin-session', value: admin.split('=')[1], domain: 'localhost', path: '/' }])

    await page.goto('/admin/emails/')
    await page.getByRole('link', { name: 'SMS' }).click()
    await expect(page).toHaveURL(/\/admin\/sms\/$/, { timeout: 60_000 })
    await expect(page.getByRole('heading', { name: 'SMS' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: MOBILE }).first()).toContainText('New offer')
    await expect(page.getByText(/\/api\/webhooks\/bulkgate\/[0-9a-f]{40}\//)).toBeAttached()

    await page.setViewportSize({ width: 360, height: 740 })
    // The menu slides away as the window narrows.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })
})
