import { test, expect } from '@playwright/test'
import { cookie, loginAdmin, makeOffer, newClient, newGarage, newRequest } from './E-helpers'
import { BASE_URL } from './base-url'

/**
 * /admin/activity and a request's timeline: what happened, worded, from EventLogs
 * (src/lib/activity.ts). One request is followed from its submit to a client who
 * pressed to book without picking a day.
 */
test.describe('The admin reads what happened', () => {
  test('a request\'s story, on the day\'s activity and on its timeline', async ({ page, request }) => {
    const client = await newClient(request, 'activity')
    const garage = await newGarage(request, { prefix: 'activity' })
    const requestId = await newRequest(request, client, { brand: 'Skoda', model: 'Octavia' })
    await makeOffer(request, garage, requestId)
    expect((await request.post('/api/notifications/seen/', {
      headers: cookie(client.token),
      data: { kind: 'offers', id: requestId },
    })).status()).toBe(200)
    expect((await request.post('/api/track/', {
      headers: cookie(client.token),
      data: { eventName: 'booking_started', metadata: { requestId, offerId: 'offer_e2e', outcome: 'no_day' } },
    })).status()).toBe(200)

    // Behind the admin's login.
    expect((await request.get('/api/admin/activity/', { headers: { Cookie: '' } })).status()).toBe(401)

    const admin = await loginAdmin(request)
    const day = await (await request.get('/api/admin/activity/', { headers: { Cookie: admin } })).json()
    const thread = day.threads.find((t: { key: string }) => t.key === requestId)
    expect(thread?.title).toBe('Skoda Octavia · Αλλαγή λαδιών')
    expect(thread?.href).toBe(`/admin/requests/${requestId}/`)
    expect(thread.lines.map((l: { text: string }) => l.text)).toEqual(expect.arrayContaining([
      'Sent the request',
      expect.stringMatching(/^Sent an offer: \d+€ \+ ΦΠΑ$/),
      'Opened the offers (1 live)',
      'Pressed to book without picking a day',
    ]))
    const garageLine = thread.lines.find((l: { text: string }) => l.text.startsWith('Sent an offer'))
    expect(garageLine.who).toBe('E2E Συνεργείο activity')
    expect(day.totals.requestsSent).toBeGreaterThan(0)

    // The request's own timeline words the same events.
    const timeline = await (await request.get(`/api/admin/requests/${requestId}/timeline/`, { headers: { Cookie: admin } })).json()
    const texts = timeline.events.map((e: { text?: string }) => e.text)
    expect(texts).toContain('Opened the offers (1 live)')
    expect(timeline.events.find((e: { eventName: string }) => e.eventName === 'booking_started')?.tone).toBe('bad')

    // And the page shows it.
    const [name, value] = admin.split('=')
    await page.context().addCookies([{ name, value, url: BASE_URL }])
    await page.goto('/admin/activity/')
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await expect(page.locator(`a[href="/admin/requests/${requestId}/"]`).first()).toBeVisible({ timeout: 60_000 })
  })
})
