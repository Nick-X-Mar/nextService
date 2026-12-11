import { test, expect } from '@playwright/test'
import dataset from '../src/data/price-examples.json'
import { CATALOG_BRANDS } from '../src/data/price-catalog-cars'
import { catalogPaths, getCatalog, modelsOf } from '../src/lib/price-catalog'

/**
 * The price pages (/kostos/): one figure per job, brand or model, the «συνήθως
 * από», drawn from src/data/price-examples.json. The site does not publish the
 * quotes themselves (product rule), and never the single cheapest one as the
 * price. These read the pages as a crawler does and add the figures up again
 * from the dataset.
 */

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The lower quartile, as one of the quotes (nearest rank): written out again here, on purpose. */
function lowerQuartile(prices: number[]): number {
  const sorted = [...prices].sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length / 4) - 1]
}

const pricesOf = (category: string, brandKey?: string, modelKeys?: string[]) =>
  dataset.examples
    .filter((e) => e.c === category && (!brandKey || e.b === brandKey) && (!modelKeys || modelKeys.includes(e.m)))
    .map((e) => e.p)

test.describe('Price pages', () => {
  test('Every page of the catalogue answers, with its own title and description, and is in the sitemap', async ({ request }) => {
    test.setTimeout(180_000)
    const sitemap = await (await request.get('/sitemap.xml')).text()
    const paths = catalogPaths()
    // The index, four jobs, and a page per model with enough quotes: tens, not hundreds.
    expect(paths.length).toBeGreaterThan(10)
    expect(paths.length).toBeLessThan(60)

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

  test('A job’s figure is the lower end of what was usually quoted, not the cheapest quote', async ({ page }) => {
    const jobs = getCatalog()
    expect(jobs.map((j) => j.job.category).sort()).toEqual(['imantas', 'meriki-vafi', 'oliki-vafi', 'symplektis'])
    for (const entry of jobs) {
      const prices = pricesOf(entry.job.category)
      const usual = lowerQuartile(prices)
      // At least three quotes in four were this much or more: what the page says.
      expect(prices.filter((p) => p >= usual).length / prices.length).toBeGreaterThanOrEqual(0.75)

      await page.goto(`/kostos/${entry.job.slug}/`)
      await expect(page.getByTestId('typical-price')).toHaveText(`${usual}€+ ΦΠΑ`)
      await expect(page).toHaveTitle(new RegExp(`συνήθως από ${usual}€ \\+ ΦΠΑ`))
      // The guide is on the page: what people ask before they ask the price.
      for (const section of entry.job.guide) {
        await expect(page.getByRole('heading', { name: section.title, exact: true })).toBeVisible()
      }
    }
  })

  test('A model’s page gives its one figure and none of the quotes behind it', async ({ page }) => {
    for (const entry of getCatalog().filter((e) => e.job.byCar)) {
      const model = modelsOf(entry)[0]
      const keys = CATALOG_BRANDS[model.brandKey].models.find((m) => m.name === model.name)!.keys
      const prices = pricesOf(entry.job.category, model.brandKey, keys)
      expect(prices.length).toBeGreaterThanOrEqual(5)
      const usual = lowerQuartile(prices)

      await page.goto(`/kostos/${entry.job.slug}/${model.slug}/`)
      await expect(page.locator('h1')).toHaveText(`${entry.job.name} ${model.brandName} ${model.name}`)
      await expect(page.getByTestId('typical-price')).toHaveText(`${usual}€+ ΦΠΑ`)
      // No table of quotes, and the cheapest one is nowhere on the page.
      await expect(page.locator('main table')).toHaveCount(0)
      const cheapest = Math.min(...prices)
      expect(cheapest).toBeLessThan(usual)
      await expect(page.locator('main')).not.toContainText(`${cheapest}€`)
    }
  })

  test('A car with too few quotes has no figure and no page, and the small jobs have none at all', async ({ page, request }) => {
    const clutch = getCatalog().find((e) => e.job.category === 'symplektis')!
    // Toyota Carina: one clutch quote in the dataset.
    expect(pricesOf('symplektis', 'toyota', ['carina']).length).toBeLessThan(5)
    expect((await request.get(`/kostos/${clutch.job.slug}/toyota-carina/`)).status()).toBe(404)
    await page.goto(`/kostos/${clutch.job.slug}/`)
    await expect(page.locator('main')).not.toContainText('Carina')
    await expect(page.locator(`main a[href="/kostos/${clutch.job.slug}/toyota-yaris/"]`)).toBeVisible()

    // Oil changes, a/c and sensors are in the dataset and stay out of the pages.
    expect(pricesOf('allagi-ladion').length).toBeGreaterThan(5)
    for (const path of ['/kostos/allagi-ladion/', '/kostos/aircondition/', '/kostos/allagi-symplekti/toyota/']) {
      expect((await request.get(path)).status(), path).toBe(404)
    }
  })

  // The sheets are typed by hand: "Clio Viber Charitou", "Matize Γιώργος",
  // "2400 Ed1 Δημοσθένης", "clio μάλλον", "Nissan Φορτηγό". The pages write
  // the allowlist's names, so none of that may reach one.
  test('Nothing the sheets wrote beside a car reaches a page', async ({ request }) => {
    test.setTimeout(180_000)
    const labels = dataset.examples.map((e) => `${e.bl} ${e.ml}`)
    const notCars = ['Charitou', 'Viber', 'Γιώργος', 'Δημοσθένης', 'μάλλον', 'Φορτηγό', 'Ed1', 'Χαντζαρίδης']
    // They are in the dataset: if a rebuild drops them, this list needs new examples.
    expect(notCars.filter((word) => labels.some((label) => label.includes(word))).length).toBeGreaterThan(3)
    for (const path of catalogPaths()) {
      const html = await (await request.get(path)).text()
      for (const word of notCars) expect(html, `${path}: ${word}`).not.toContain(word)
    }
  })

  test('«Ζήτα προσφορά» on a model’s page opens the request form on that job and that car', async ({ page }) => {
    await page.goto('/kostos/allagi-symplekti/toyota-yaris/')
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
      expect(llms).toContain(`[${job.job.name} — συνήθως από ${job.from}€ + ΦΠΑ, από ${job.quoteCount} προσφορές](`)
      expect(llms).toContain(`/kostos/${job.job.slug}/)`)
    }
  })
})
