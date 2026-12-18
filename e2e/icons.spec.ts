import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ICON_NAMES } from '../src/lib/icons'
import { loginAdmin } from './E-helpers'

/**
 * Only the icons in src/lib/icons.ts are downloaded; any other renders as its
 * word. This reads the code for every icon name it can name literally and fails
 * on one that is missing from the list. Names that only come from the database
 * (hot deals, page blocks) are checked by the admin forms on save.
 */

const SRC = join(__dirname, '..', 'src')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.(tsx?|json)$/.test(name) ? [path] : []
  })
}

function iconsInCode(): Map<string, string> {
  const found = new Map<string, string>()
  const add = (name: string, file: string) => { if (!found.has(name)) found.set(name, file.replace(SRC, 'src')) }
  for (const file of files(SRC)) {
    if (file.endsWith('icons.ts')) continue
    const code = readFileSync(file, 'utf8')
    // <Icon name="x" />, and every quoted name inside name={cond ? 'a' : 'b'}
    for (const m of code.matchAll(/<Icon\b[\s\S]*?\bname=(\{[^}]*\}|"[^"]*")/g)) {
      for (const q of m[1].matchAll(/['"`]([a-z0-9_]+)['"`]/g)) {
        if (!['credit', 'expired', 'open', 'primary', 'appointment', 'left'].includes(q[1])) add(q[1], file)
      }
    }
    // <span className="material-symbols-outlined">x</span>
    for (const m of code.matchAll(/material-symbols-outlined[^>]*>\s*([a-z0-9_]+)\s*</g)) add(m[1], file)
    // <span className="material-symbols-outlined" data-icon="x" />
    for (const m of code.matchAll(/\bdata-icon="([a-z0-9_]+)"/g)) add(m[1], file)
    // { icon: 'x' } in config arrays and data, and "icon": "x" in JSON
    for (const m of code.matchAll(/\bicon\s*:\s*['"]([a-z0-9_]+)['"]/g)) add(m[1], file)
    for (const m of code.matchAll(/"icon"\s*:\s*"([a-z0-9_]+)"/g)) add(m[1], file)
  }
  return found
}

test('Every icon the code uses is in the downloaded icon set', () => {
  const known = new Set<string>(ICON_NAMES)
  const missing = [...iconsInCode()].filter(([name]) => !known.has(name))
  expect(missing, 'add these to src/lib/icons.ts').toEqual([])
})

test('The icon set is sorted, as Google requires, and the self-hosted font matches it', async ({ request }) => {
  expect([...ICON_NAMES]).toEqual([...ICON_NAMES].sort())
  // The font in src/app/fonts/ is downloaded for one list of names; an icon added
  // since would render as its word until scripts/fetch-icon-font.ts is re-run.
  const built = JSON.parse(readFileSync(join(SRC, 'app', 'fonts', 'material-symbols-outlined.json'), 'utf8'))
  expect(built.iconNames, 'run: npx tsx scripts/fetch-icon-font.ts').toEqual([...ICON_NAMES])
  // Served from our own domain: no render-blocking stylesheet on Google's, and
  // the @font-face in the app's own CSS.
  const html = await (await request.get('/about/')).text()
  expect(html).not.toContain('fonts.googleapis.com')
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1])
  const css = (await Promise.all(sheets.map(async (href) => (await request.get(href)).text()))).join('\n')
  expect(css).toMatch(/@font-face\s*{[^}]*materialSymbols[^}]*\.woff2/)
})

test('No public page has an icon\'s name in its text', async ({ request }) => {
  // An icon written as text ("arrow_forward") is read out by everything that
  // reads the page as text: search snippets, AI crawlers, copy and paste. The
  // name belongs in data-icon, which CSS draws (`Icon` does it).
  const deals: { slug: string }[] = await (await request.get('/api/hot-deals/')).json()
  const slug = deals[0]?.slug ?? 'service-auto'
  const paths = ['/', `/offer/${slug}/`, '/faq/', '/about/', '/contact/', '/locations/', '/location/peiraias/',
    '/register-professional/', '/login/', '/app/', '/terms/', '/privacy/',
    '/kostos/', '/kostos/allagi-symplekti/', '/kostos/oliki-vafi-aftokinitou/', '/kostos/allagi-symplekti/toyota-yaris/']
  for (const path of paths) {
    const html = await (await request.get(path)).text()
    expect(html, path).toContain('data-icon="')
    const asText = [...html.matchAll(/<span[^>]*class="[^"]*material-symbols-outlined[^"]*"[^>]*>([^<]+)</g)].map((m) => m[1])
    expect(asText, `${path}: use <Icon>, or data-icon on the span`).toEqual([])
  }
})

test('An icon drawn from data-icon is the glyph, at the size of one', async ({ page }) => {
  await page.goto('/faq/')
  // Inside the page, not the header: its menu icon is hidden on a wide screen.
  const icon = page.locator('main .material-symbols-outlined[data-icon]:visible').first()
  await expect(icon).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const drawn = await icon.evaluate((el) => {
    const before = getComputedStyle(el, '::before')
    const box = el.getBoundingClientRect()
    return {
      content: before.content,
      text: el.textContent,
      square: Math.abs(box.width - box.height) < 1,
      // The font turns the whole name into one glyph, as wide as the box. Spelt
      // out in letters it would overflow the box several times over.
      overflow: el.scrollWidth - el.clientWidth,
    }
  })
  expect(drawn.content).toBe(`"${await icon.getAttribute('data-icon')}"`)
  expect(drawn.text).toBe('')
  expect(drawn.square).toBe(true)
  expect(drawn.overflow).toBeLessThanOrEqual(1)
})

test('The admin cannot save an icon that is not in the set', async ({ request }) => {
  const Cookie = await loginAdmin(request)
  const res = await request.post('/api/admin/hot-deals/', {
    headers: { Cookie },
    data: { title: 'E2E icon', icon: 'not_an_icon_xyz' },
  })
  expect(res.status()).toBe(400)
  expect((await res.json()).error).toContain('not_an_icon_xyz')
})
