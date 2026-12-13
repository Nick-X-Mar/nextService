import { test, expect } from '@playwright/test'
import { registerClient, loginViaAPI, setAuthCookie } from './helpers'
import { INDEXNOW_KEY } from '../src/lib/indexnow'
import { loginAdmin } from './E-helpers'

/**
 * Browser-level checks for the public pages: the one accordion rule the whole app
 * follows, the copy that says what NextService is, and the footer's relationship with
 * the signed-in sidebar.
 */

test.describe('FAQ accordion', () => {
  test('Opening one answer closes the previous one', async ({ page }) => {
    await page.goto('/faq/')
    const cards = page.locator('[data-expandable]')
    const toggle = (i: number) => cards.nth(i).locator('button[aria-expanded]')
    await expect(cards.first()).toBeVisible()

    await cards.nth(0).click()
    await expect(toggle(0)).toHaveAttribute('aria-expanded', 'true')

    await cards.nth(1).click()
    await expect(toggle(1)).toHaveAttribute('aria-expanded', 'true')
    // The rule: one open at a time.
    await expect(toggle(0)).toHaveAttribute('aria-expanded', 'false')
  })

  test('Only the arrow closes an open card', async ({ page }) => {
    await page.goto('/faq/')
    const card = page.locator('[data-expandable]').first()
    const toggle = card.locator('button[aria-expanded]')

    await card.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    // Clicking the open card again must NOT collapse it — that was the behaviour
    // that kept snapping cards shut while people were reading them.
    await card.locator('h3').click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  test('A screen reader gets the question as a button and the answer as text', async ({ page }) => {
    await page.goto('/faq/')
    const card = page.locator('[data-expandable]').first()
    const question = (await card.locator('h3').innerText()).trim()
    const toggle = page.getByRole('button', { name: question, exact: true })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    // The answer is plain text beside the button, not inside it.
    const body = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`)
    await expect(body).toBeVisible()
    await expect(body.getByRole('button')).toHaveCount(0)
  })

  test('Answers stay in the HTML while collapsed, for crawlers', async ({ page }) => {
    const response = await page.goto('/faq/')
    const html = (await response?.text()) ?? ''
    expect(html).toContain('Συνεργαζόμαστε με συνεργεία στην Αττική.')
  })
})

test.describe('Public copy', () => {
  // AI search quotes these back as a reason not to use the site. Where no garage
  // exists the pages claim nothing; they do not apologise for it either.
  test('The copy does not talk down the network', async ({ request }) => {
    const paths = ['/', '/faq/', '/about/', '/locations/', '/location/athens-center/', '/location/notia-proastia/', '/location/peiraias/', '/llms.txt']
    for (const path of paths) {
      const body = await (await request.get(path)).text()
      for (const phrase of ['ακόμη μικρό', 'ξεκίνησε πρόσφατα', 'Όχι ακόμη', 'Προς το παρόν', 'επεκτείνεται', 'υπό επέκταση', 'Άγιο Δημήτριο', 'ή και καμία', 'Ενεργά συνεργεία', 'Σύντομα']) {
        expect(body, `${path}: ${phrase}`).not.toContain(phrase)
      }
    }
  })

  test('We call ourselves a platform, not a marketplace', async ({ page }) => {
    for (const path of ['/faq/', '/about/']) {
      const response = await page.goto(path)
      const html = ((await response?.text()) ?? '').toLowerCase()
      expect(html).not.toContain('marketplace')
    }
  })

  test('The coverage question is answered: Attica', async ({ page }) => {
    await page.goto('/faq/')
    // The answers ship collapsed (present in the HTML, hidden by CSS), so open the
    // coverage question before asserting the reader can actually see it.
    const coverage = page.locator('[data-expandable]', {
      hasText: 'Σε ποιες περιοχές λειτουργείτε;',
    }).first()
    await coverage.click()
    await expect(coverage.getByText('Συνεργαζόμαστε με συνεργεία στην Αττική.')).toBeVisible()
  })
})

test.describe('Signed-in chrome', () => {
  test('Footer clears the sidebar instead of hiding behind it', async ({ page, request }) => {
    const email = `e2e-footer-${Date.now()}@test.com`
    const reg = await registerClient(request, email, 'TestPass123')
    const login = await loginViaAPI(request, email, 'TestPass123', 'client')
    await setAuthCookie(page, login.token)

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await page.evaluate((id: string) => {
      localStorage.setItem('clientId', id)
      localStorage.setItem('userType', 'client')
    }, reg.client.id)

    await page.goto('/terms/')
    const sidebar = page.locator('aside')
    await expect(sidebar).toBeVisible()

    const sidebarBox = await sidebar.boundingBox()
    const footerBox = await page.locator('footer').boundingBox()
    expect(footerBox).toBeTruthy()
    expect(footerBox!.x).toBeGreaterThanOrEqual((sidebarBox?.width ?? 0) - 1)
  })

  test('The profile chip in the header links to the profile', async ({ page, request }) => {
    const email = `e2e-chip-${Date.now()}@test.com`
    const reg = await registerClient(request, email, 'TestPass123')
    const login = await loginViaAPI(request, email, 'TestPass123', 'client')
    await setAuthCookie(page, login.token)

    await page.goto('/')
    await page.evaluate((id: string) => {
      localStorage.setItem('clientId', id)
      localStorage.setItem('userType', 'client')
    }, reg.client.id)
    await page.goto('/')

    const chip = page.getByLabel('Το προφίλ μου')
    await expect(chip).toBeVisible()
    await expect(chip).toHaveAttribute('href', `/profile/${reg.client.id}/`)
  })
})

test.describe('Completed-job pages', () => {
  test('An unknown offer slug is a real 404, not a soft one', async ({ page }) => {
    const response = await page.goto('/offer/e2e-no-such-offer/')
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: 'Η εργασία δεν βρέθηκε' })).toBeVisible()
  })

  // The homepage used to ship the jobs of offers.json in its HTML and swap in
  // the admin's after load, and llms.txt was a typed file: a crawler read five
  // jobs where a visitor saw six, under other titles.
  test('The homepage HTML and llms.txt list the jobs the admin has live', async ({ request }) => {
    const deals: { slug: string; title: string; price: string }[] = await (await request.get('/api/hot-deals/')).json()
    expect(deals.length).toBeGreaterThan(0)
    const home = await (await request.get('/')).text()
    const llmsResponse = await request.get('/llms.txt')
    expect(llmsResponse.headers()['content-type']).toContain('text/plain')
    const llms = await llmsResponse.text()
    for (const deal of deals) {
      // Once: the row's copies on either side, which let it turn without an
      // end, are the browser's. The HTML used to carry every job three times.
      expect(home.split(`href="/offer/${deal.slug}/"`).length - 1, `homepage: ${deal.slug}`).toBe(1)
      expect(llms, `llms.txt: ${deal.slug}`).toContain(`/offer/${deal.slug}/)`)
      expect(llms, `llms.txt: ${deal.title}`).toContain(`[${deal.title} — ${deal.price} + ΦΠΑ`)
    }
  })

  // Four of the six live deals had a description of 171-193 characters, which a
  // results page cuts mid-word, and all six homepage links read the same
  // «Δες την εργασία», to a screen reader and to a crawler alike.
  test("A job's description fits a results page, and the homepage's link to it names the job", async ({ page, request }) => {
    const deals: { slug: string; title: string }[] = await (await request.get('/api/hot-deals/')).json()
    expect(deals.length).toBeGreaterThan(0)
    for (const deal of deals) {
      await page.goto(`/offer/${deal.slug}/`)
      const description = (await page.locator('meta[name="description"]').getAttribute('content')) ?? ''
      expect(description, deal.slug).toContain(deal.title)
      expect(description.length, `${deal.slug}: ${description}`).toBeLessThanOrEqual(160)
    }
    await page.goto('/')
    for (const deal of deals) {
      const link = page.locator(`a[href="/offer/${deal.slug}/"]`).first()
      await expect(link).toHaveText(`Δες την εργασία: ${deal.title}`)
      // The icon beside the words is decoration: its name stays out of the link's.
      await expect(link).not.toHaveAccessibleName(/build/)
    }
  })

  // Amplify serves public/ with max-age=5, so the logo was asked for again on
  // every page and the photo on every visit. An imported file is served under
  // a hashed name from /_next/static/, which a browser keeps for a year.
  test("The logo and the homepage's photo come from the build's hashed files", async ({ request }) => {
    const home = await (await request.get('/')).text()
    const sources = [...new Set([...home.matchAll(/(?:srcSet|srcset|src)="(\/_next\/static\/media\/[^"]+)"/g)].map((m) => m[1]))]
    for (const name of [/road-mobile\.\w+\.avif$/, /road-desktop\.\w+\.avif$/, /road-desktop\.\w+\.webp$/, /next_logo_on_dark\.\w+\.svg$/]) {
      expect(sources.some((s) => name.test(s)), String(name)).toBe(true)
    }
    for (const source of sources) expect((await request.get(source)).status(), source).toBe(200)
    expect(home).not.toContain('"/images/home/')
    expect(home).not.toContain('"/images/next_logo')
  })

  test("The homepage's row of jobs still turns past its last card, and a refresh of the list leaves it where it is", async ({ page, request }) => {
    const deals: unknown[] = await (await request.get('/api/hot-deals/')).json()
    // The page refreshes the list once it runs. Held back here until the row
    // has been moved: landing after a first swipe, it used to send the row
    // back to its first card.
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    await page.route('**/api/hot-deals/', async (route) => {
      await held
      await route.continue()
    })
    const refreshed = page.waitForResponse('**/api/hot-deals/')

    await page.goto('/')
    const section = page.locator('#offers')
    await section.scrollIntoViewIfNeeded()
    // The copies arrive with the script; the row is three times the jobs then.
    await expect(section.locator('a[href^="/offer/"]')).toHaveCount(deals.length * 3, { timeout: 30_000 })

    const dot = (n: number) => section.getByRole('button', { name: `Εργασία ${n}`, exact: true })
    const next = section.getByRole('button', { name: 'Επόμενη εργασία' })
    await expect(dot(1)).toHaveAttribute('aria-current', 'true')
    await next.click()
    await expect(dot(2)).toHaveAttribute('aria-current', 'true')
    release()
    await refreshed
    await page.waitForTimeout(600)
    await expect(dot(2)).toHaveAttribute('aria-current', 'true')

    for (let i = 2; i <= deals.length; i++) {
      await next.click()
      await expect(dot((i % deals.length) + 1)).toHaveAttribute('aria-current', 'true')
      // The row steps back into its middle copy before the next press.
      await page.waitForTimeout(600)
    }
    await expect(dot(1)).toHaveAttribute('aria-current', 'true')
    await section.getByRole('button', { name: 'Προηγούμενη εργασία' }).click()
    await expect(dot(deals.length)).toHaveAttribute('aria-current', 'true')
  })
})

test.describe('IndexNow', () => {
  // Bing fetches the key from the site root before it accepts a submission
  // (src/lib/indexnow.ts); without the file every submission is a 403.
  test('The key file is served at the root and holds the key', async ({ request }) => {
    const res = await request.get(`/${INDEXNOW_KEY}.txt`, { maxRedirects: 0 })
    expect(res.status()).toBe(200)
    expect((await res.text()).trim()).toBe(INDEXNOW_KEY)
  })

  // Each write also tells IndexNow (a no-op off production): reading the old
  // slug back from the write must not get in the way of the write itself.
  test('The admin can still add, rename and remove a deal', async ({ request }) => {
    const Cookie = await loginAdmin(request)
    const stamp = Date.now()
    const created = await request.post('/api/admin/hot-deals/', {
      headers: { Cookie },
      data: { title: `E2E IndexNow ${stamp}`, category: 'service', isActive: false },
    })
    expect(created.status()).toBe(200)
    const { deal } = await created.json()
    try {
      const renamed = await request.put(`/api/admin/hot-deals/${deal.dealId}/`, {
        headers: { Cookie },
        data: { slug: `e2e-indexnow-${stamp}` },
      })
      expect(renamed.status()).toBe(200)
      const read = await request.get(`/api/admin/hot-deals/${deal.dealId}/`, { headers: { Cookie } })
      expect((await read.json()).slug).toBe(`e2e-indexnow-${stamp}`)
    } finally {
      const removed = await request.delete(`/api/admin/hot-deals/${deal.dealId}/`, { headers: { Cookie } })
      expect(removed.status()).toBe(200)
    }
  })
})
