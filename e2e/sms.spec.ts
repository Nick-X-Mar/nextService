import { randomUUID } from 'crypto'
import { test, expect, type APIRequestContext } from '@playwright/test'
import {
  OFFER_DATES,
  PASSWORD,
  cookie,
  eventsAbout,
  loginAdmin,
  newClient,
  newGarage,
  newRequest,
  type TestGarage,
} from './E-helpers'
import { setClientFields } from './b-helpers'
import { getServiceRequest, insertCompetingOffer, putEvent } from './dynamo-helpers'
import { smsParts } from '../src/lib/bulkgate'
import { requestLinkCode } from '../src/lib/request-link'
import { smsCreditLevel } from '../src/lib/sms-credit'
import { firstOfferSmsText } from '../src/utils/smsText'

/**
 * The SMS a client gets when the first offer on a request arrives
 * (src/utils/firstOfferSms.ts), the short link it carries (/r/<code>/), and
 * the admin's view of them: /admin/sms/, fed by BulkGate's delivery reports.
 *
 * A local server never sends one: each is still logged, as an `sms_sent`
 * event with outcome `skipped` and reason `local`, and that is what these
 * count. Real delivery is checked with scripts/send-test-sms.ts.
 */

const MOBILE = '+306900000001'

function offer(request: APIRequestContext, garage: TestGarage, requestId: string) {
  return request.post('/api/offers', {
    headers: cookie(garage.token),
    data: { serviceRequestId: requestId, offerAmount: 150, benefits: [], availabilityDates: OFFER_DATES },
  })
}

const smsOf = (requestId: string) => eventsAbout(requestId, 'sms_sent')

async function clientWithMobile(request: APIRequestContext, prefix: string) {
  const client = await newClient(request, prefix)
  await setClientFields(client.clientId, { phoneNumber: MOBILE })
  return client
}

test.describe('The first offer on a request, by SMS', () => {
  test('texts the client once: later offers do not', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-first')
    const requestId = await newRequest(request, client)
    const [first, second] = [await newGarage(request, { prefix: 'sms-a' }), await newGarage(request, { prefix: 'sms-b' })]

    const created = await offer(request, first, requestId)
    expect(created.status(), await created.text()).toBe(200)

    const [sms] = await smsOf(requestId)
    expect(sms?.metadata).toEqual({ kind: 'first_offer', outcome: 'skipped', reason: 'local' })
    expect(sms.clientId).toBe(client.clientId)
    expect(sms.garageId).toBe(first.id)
    // The log says what happened, never to which number.
    expect(JSON.stringify(sms)).not.toContain(MOBILE.slice(4))
    expect((await getServiceRequest(requestId))?.firstOfferSmsAt).toBeTruthy()

    expect((await offer(request, second, requestId)).status()).toBe(200)
    expect(await smsOf(requestId)).toHaveLength(1)
  })

  test('two garages quoting at the same moment never send two', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-race')
    const requestId = await newRequest(request, client)
    const garages = await Promise.all([newGarage(request, { prefix: 'sms-r1' }), newGarage(request, { prefix: 'sms-r2' })])

    const responses = await Promise.all(garages.map((g) => offer(request, g, requestId)))
    for (const r of responses) expect(r.status()).toBe(200)
    expect((await smsOf(requestId)).length).toBeLessThanOrEqual(1)
  })

  test('a request that already had an offer before SMS existed gets none', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-legacy')
    const requestId = await newRequest(request, client)
    await insertCompetingOffer(requestId, 120, OFFER_DATES)

    const garage = await newGarage(request, { prefix: 'sms-legacy' })
    expect((await offer(request, garage, requestId)).status()).toBe(200)
    expect(await smsOf(requestId)).toHaveLength(0)
    expect((await getServiceRequest(requestId))?.firstOfferSmsAt).toBeUndefined()
  })

  test('a client with no mobile on file is logged, not texted', async ({ request }) => {
    const client = await newClient(request, 'sms-nophone')
    const requestId = await newRequest(request, client)
    const garage = await newGarage(request, { prefix: 'sms-nophone' })

    expect((await offer(request, garage, requestId)).status()).toBe(200)
    const [sms] = await smsOf(requestId)
    expect(sms?.metadata).toEqual({ kind: 'first_offer', outcome: 'skipped', reason: 'no_number' })
  })

  test('an offer the admin assigns counts as the first too', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-admin')
    const requestId = await newRequest(request, client)
    const garage = await newGarage(request, { prefix: 'sms-admin' })
    const admin = await loginAdmin(request)

    const assigned = await request.post(`/api/admin/requests/${requestId}/assign`, {
      headers: { Cookie: admin },
      data: { garageId: garage.id, price: 180, availabilityDates: OFFER_DATES },
    })
    expect(assigned.status(), await assigned.text()).toBe(200)
    const [sms] = await smsOf(requestId)
    expect(sms?.metadata).toMatchObject({ kind: 'first_offer', outcome: 'skipped' })
  })
})

test.describe("The SMS's short link", () => {
  test('opens the request for its owner, and sends anyone else home', async ({ request }) => {
    const client = await clientWithMobile(request, 'sms-link')
    const requestId = await newRequest(request, client)
    // The SMS carries the start of the id, so that it fits in one part.
    const link = `/r/${requestLinkCode(requestId)}/`
    expect(link).toHaveLength('/r/12345678/'.length)

    const signedOut = await request.get(link, { maxRedirects: 0, headers: { Cookie: '' } })
    expect(signedOut.status()).toBe(307)
    expect(signedOut.headers()['location']).toBe(`/login/?next=${encodeURIComponent(link)}`)

    const owner = await request.get(link, { maxRedirects: 0, headers: cookie(client.token) })
    expect(owner.headers()['location']).toBe(`/requests/${client.clientId}/details/${requestId}/`)
    const whole = await request.get(`/r/${requestId}/`, { maxRedirects: 0, headers: cookie(client.token) })
    expect(whole.headers()['location']).toBe(`/requests/${client.clientId}/details/${requestId}/`)
    // Too short to mean one request.
    const stub = await request.get(`/r/${requestId.slice(0, 4)}/`, { maxRedirects: 0, headers: cookie(client.token) })
    expect(stub.headers()['location']).toBe('/app/open/')

    const stranger = await newClient(request, 'sms-stranger')
    const other = await request.get(link, { maxRedirects: 0, headers: cookie(stranger.token) })
    expect(other.headers()['location']).toBe('/app/open/')

    const garage = await newGarage(request, { prefix: 'sms-link' })
    const asGarage = await request.get(link, { maxRedirects: 0, headers: cookie(garage.token) })
    expect(asGarage.headers()['location']).toBe('/app/open/')
  })

  test('signing in from it lands on the request', async ({ page, request }) => {
    const client = await clientWithMobile(request, 'sms-login')
    const requestId = await newRequest(request, client)

    await page.goto(`/r/${requestLinkCode(requestId)}/`)
    await expect(page).toHaveURL(/\/login\/\?next=/)
    await page.locator('input[type=email]').fill(client.email)
    await page.locator('input[type=password]').fill(PASSWORD)
    await page.getByRole('button', { name: 'Σύνδεση' }).last().click()
    await page.waitForURL(`**/requests/${client.clientId}/details/${requestId}/**`)
  })
})

test.describe('What an SMS costs', () => {
  test('the first-offer text is one SMS in production whatever the request, with room to spare', () => {
    const text = firstOfferSmsText('sr-1a2b3c4d-0000-4000-8000-000000000000', 'https://www.nextservice.gr')
    expect(text).toBe('Νέα προσφορά για το αίτημά σου! https://nextservice.gr/r/1a2b3c4d/')
    for (let i = 0; i < 500; i++) {
      const any = firstOfferSmsText(`sr-${randomUUID()}`, 'https://www.nextservice.gr')
      expect(any).toHaveLength(66)
      expect(smsParts(any)).toBe(1)
    }
    // Staging's long address is left out, so that a test costs one as well.
    const staging = firstOfferSmsText('sr-1a2b3c4d-0000-4000-8000-000000000000', 'https://dev.d3ku6yajf4j6y8.amplifyapp.com')
    expect(staging).toBe('Νέα προσφορά για το αίτημά σου! /r/1a2b3c4d/')
    expect(smsParts(staging)).toBe(1)
    expect(smsParts('α'.repeat(70))).toBe(1)
    expect(smsParts('α'.repeat(71))).toBe(2)
    expect(smsParts('α'.repeat(135))).toBe(3)
  })

  test('the admin is told under 5€, under 1€ and when no SMS is left', () => {
    // A credit is one SMS, 0.033€: 5€ is 151.5 of them, 1€ is 30.3.
    expect(smsCreditLevel(152)).toBe('ok')
    expect(smsCreditLevel(151)).toBe('low')
    expect(smsCreditLevel(31)).toBe('low')
    expect(smsCreditLevel(30)).toBe('critical')
    expect(smsCreditLevel(1)).toBe('critical')
    expect(smsCreditLevel(0.9)).toBe('empty')
    expect(smsCreditLevel(0)).toBe('empty')
  })
})

test.describe("The admin's SMS page", () => {
  /** An SMS that BulkGate took, as sendSms() logs it: a local server never gets that far. */
  async function sentSms(clientId: string, parts = 1) {
    const smsId = `sms-e2e${Date.now()}${Math.floor(Math.random() * 1e6)}`
    await putEvent({ eventName: 'sms_sent', clientId, metadata: { kind: 'first_offer', outcome: 'sent', smsId, parts } })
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
      .find((i: { client: { id: string } | null }) => i.client?.id === client.clientId)

    // Taken, nothing reported yet: one credit a part.
    expect(await row()).toMatchObject({ status: 'sent', credits: 2, client: { phone: MOBILE } })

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
    await expect(page).toHaveURL(/\/admin\/sms\/$/)
    await expect(page.getByRole('heading', { name: 'SMS' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: MOBILE }).first()).toContainText('First offer')
    await expect(page.getByText(/\/api\/webhooks\/bulkgate\/[0-9a-f]{40}\//)).toBeAttached()

    await page.setViewportSize({ width: 360, height: 740 })
    // The menu slides away as the window narrows.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })
})
