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
import { getServiceRequest, insertCompetingOffer } from './dynamo-helpers'

/**
 * The SMS a client gets when the first offer on a request arrives
 * (src/utils/firstOfferSms.ts), and the short link it carries (/r/<id>/).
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
    const link = `/r/${requestId}/`

    const signedOut = await request.get(link, { maxRedirects: 0, headers: { Cookie: '' } })
    expect(signedOut.status()).toBe(307)
    expect(signedOut.headers()['location']).toBe(`/login/?next=${encodeURIComponent(link)}`)

    const owner = await request.get(link, { maxRedirects: 0, headers: cookie(client.token) })
    expect(owner.headers()['location']).toBe(`/requests/${client.clientId}/details/${requestId}/`)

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

    await page.goto(`/r/${requestId}/`)
    await expect(page).toHaveURL(/\/login\/\?next=/)
    await page.locator('input[type=email]').fill(client.email)
    await page.locator('input[type=password]').fill(PASSWORD)
    await page.getByRole('button', { name: 'Σύνδεση' }).last().click()
    await page.waitForURL(`**/requests/${client.clientId}/details/${requestId}/**`)
  })
})
