import { test, expect } from '@playwright/test'
import dataset from '../src/data/price-examples.json'
import { CATALOG_BRANDS } from '../src/data/price-catalog-cars'
import { catalogPaths, getCatalog } from '../src/lib/price-catalog'

/**
 * The price pages (/kostos/): every figure on them is one quote of
 * src/data/price-examples.json, and every name is one the allowlist
 * (src/data/price-catalog-cars.ts) wrote. These read the pages as a crawler
 * does, and add them up against the dataset.
 */

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test.describe('Price pages', () => {
  test('Every page of the catalogue answers, with its own title and description, and is in the sitemap', async ({ request }) => {
    test.setTimeout(180_000)
    const sitemap = await (await request.get('/sitemap.xml')).text()
    const paths = catalogPaths()
    expect(paths.length).toBeGreaterThan(50)

    const titles = new Map<string, string>()
    for (const path of paths) {
      const response = await request.get(path)
      expect(response.status(), path).toBe(200)
      const html = await response.text()
      expect(html.match(/<h1[\s>]/g)?.length, `${path}: one h1`).toBe(1)
      expect(html, `${path}: canonical`).toMatch(new RegExp(`<link rel="canonical" href="[^"]*${escapeRegExp(path)}"`))

      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? ''
      expect(titles.get(title), `${path}: same title as another page — ${title}`).toBeUndefined()
      titles.set(title, path)

      const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ''
      expect(description.length, `${path}: ${description}`).toBeGreaterThan(60)
      expect(description.length, `${path}: ${description}`).toBeLessThanOrEqual(160)

      expect(sitemap, `sitemap: ${path}`).toContain(`${path}</loc>`)
    }
  })

  test("A model's page shows each of its quotes, and its «από» is the lowest of them", async ({ page }) => {
    for (const entry of getCatalog()) {
      // The job's most-quoted model, added up here from the dataset itself.
      const model = entry.brands.flatMap((b) => b.models).sort((a, b) => b.quotes.length - a.quotes.length)[0]
      const brandKey = entry.brands.find((b) => b.slug === model.brandSlug)!.key
      const keys = CATALOG_BRANDS[brandKey].models.find((m) => m.name === model.name)!.keys
      const prices = dataset.examples
        .filter((e) => e.c === entry.job.category && e.b === brandKey && keys.includes(e.m))
        .map((e) => e.p)
      expect(prices.length).toBeGreaterThanOrEqual(3)

      await page.goto(`/kostos/${entry.job.slug}/${model.brandSlug}/${model.slug}/`)
      await expect(page.locator('h1')).toHaveText(`${entry.job.name} ${model.brandName} ${model.name}`)
      const shown = (await page.locator('tbody tr td:last-child').allInnerTexts()).map((t) => parseInt(t, 10))
      expect([...shown].sort((a, b) => a - b)).toEqual([...prices].sort((a, b) => a - b))
      // Garages quote net of VAT, and every price says so.
      for (const cell of await page.locator('tbody tr td:last-child').allInnerTexts()) expect(cell).toContain('+ ΦΠΑ')
      await expect(page).toHaveTitle(new RegExp(`από ${Math.min(...prices)}€ \\+ ΦΠΑ`))
    }
  })

  // The sheets are typed by hand: "Clio Viber Charitou", "Matize Γιώργος",
  // "2400 Ed1 Δημοσθένης", "clio μάλλον", "Nissan Φορτηγό". The pages write
  // the allowlist's names, so none of that may reach one.
  test('Nothing the sheets wrote beside a car reaches a page', async ({ request }) => {
    test.setTimeout(180_000)
    const labels = dataset.examples.map((e) => `${e.bl} ${e.ml}`)
    const notCars = ['Charitou', 'Viber', 'Γιώργος', 'Δημοσθένης', 'μάλλον', 'Φορτηγό', 'Ed1']
    // They are in the dataset: if a rebuild drops them, this list needs new examples.
    expect(notCars.filter((word) => labels.some((label) => label.includes(word))).length).toBeGreaterThan(3)
    for (const path of catalogPaths()) {
      const html = await (await request.get(path)).text()
      for (const word of notCars) expect(html, `${path}: ${word}`).not.toContain(word)
    }
  })

  test('A model with too few quotes for a page is listed on its job’s page without a link, and has no address', async ({ page, request }) => {
    const entry = getCatalog()[0]
    const brand = entry.brands[0]
    const small = brand.models.find((m) => !m.hasPage)!
    const big = brand.models.find((m) => m.hasPage)!
    expect((await request.get(`/kostos/${entry.job.slug}/${brand.slug}/${small.slug}/`)).status()).toBe(404)

    await page.goto(`/kostos/${entry.job.slug}/`)
    const block = page.locator(`details#${brand.slug}`)
    // The brands with most quotes start open; the rest are in the page, closed.
    await expect(block).toHaveAttribute('open', '')
    await expect(page.locator('details:not([open])').first()).toBeAttached()
    await expect(block.getByRole('rowheader', { name: small.name, exact: false }).first()).toBeVisible()
    await expect(block.locator(`a[href="/kostos/${entry.job.slug}/${brand.slug}/${small.slug}/"]`)).toHaveCount(0)
    await expect(block.locator(`a[href="/kostos/${entry.job.slug}/${brand.slug}/${big.slug}/"]`)).toBeVisible()
  })

  test('«Ζήτα προσφορά» on a model’s page opens the request form on that job and that car', async ({ page }) => {
    await page.goto('/kostos/allagi-symplekti/toyota/yaris/')
    await page.getByRole('button', { name: 'Ζήτα προσφορά για το δικό σου Yaris' }).first().click()
    await page.waitForURL('**/car-details/**')
    await expect(page.getByText('Αλλαγή δίσκου πλατό').first()).toBeVisible()
    await expect.poll(async () =>
      page.evaluate(() => {
        const draft = JSON.parse(localStorage.getItem('nextservice-form-data') || '{}')
        return [draft.category, String(draft.brand).toLowerCase(), draft.model].join('/')
      })
    ).toBe('symplektis/toyota/Yaris')
  })

  test('The homepage, the footer, a job page of the same job and llms.txt all lead to them', async ({ page, request }) => {
    const entry = getCatalog()[0]
    await page.goto('/')
    await expect(page.locator('#offers a[href="/kostos/"]')).toBeVisible()
    await expect(page.locator('footer a[href="/kostos/"]')).toHaveText('Κόστος εργασιών')

    const deals: { slug: string; category: string }[] = await (await request.get('/api/hot-deals/')).json()
    const deal = deals.find((d) => d.category === entry.job.category)
    expect(deal, `a job of category ${entry.job.category}`).toBeTruthy()
    await page.goto(`/offer/${deal!.slug}/`)
    await expect(page.locator(`a[href="/kostos/${entry.job.slug}/"]`)).toContainText(entry.job.name)

    const llms = await (await request.get('/llms.txt')).text()
    for (const job of getCatalog()) {
      expect(llms).toContain(`/kostos/${job.job.slug}/)`)
      expect(llms).toContain(`${job.job.name} — ${job.quoteCount} προσφορές σε ${job.modelCount} μοντέλα, από ${job.from}€ + ΦΠΑ`)
    }
  })
})
