/**
 * Tells Bing (and the other IndexNow engines) which pages of www.nextservice.gr
 * changed. Run it after a production deploy that added or changed pages; the
 * admin's hot-deal edits already notify by themselves (`notifyIndexNow`).
 *
 * Usage (a dry run, listing what it would send, unless --send is given):
 *   npx tsx scripts/indexnow.ts --since 2026-12-11      # sitemap pages dated that day or later
 *   npx tsx scripts/indexnow.ts /kostos/ /kostos/allagi-symplekti/
 *   npx tsx scripts/indexnow.ts --all                   # the whole sitemap; once, not per deploy
 *   ... --send                                          # actually submit
 *
 * The pages come from the live sitemap, so the deploy must have finished.
 */
import { submitToIndexNow } from '../src/lib/indexnow'

const SITE = 'https://www.nextservice.gr'

interface SitemapEntry { url: string; lastmod?: string }

async function readSitemap(): Promise<SitemapEntry[]> {
  const res = await fetch(`${SITE}/sitemap.xml`)
  if (!res.ok) throw new Error(`sitemap.xml: HTTP ${res.status}`)
  const xml = await res.text()
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, body]) => ({
    url: body.match(/<loc>(.*?)<\/loc>/)?.[1].trim() ?? '',
    lastmod: body.match(/<lastmod>(.*?)<\/lastmod>/)?.[1].trim(),
  })).filter((e) => e.url)
}

async function main() {
  const args = process.argv.slice(2)
  const send = args.includes('--send')
  const all = args.includes('--all')
  const sinceAt = args.indexOf('--since')
  const since = sinceAt >= 0 ? args[sinceAt + 1] : undefined
  if (sinceAt >= 0 && (!since || Number.isNaN(Date.parse(since)))) throw new Error('--since needs a date, e.g. 2026-12-11')
  const paths = args.filter((a, i) => !a.startsWith('--') && (sinceAt < 0 || i !== sinceAt + 1))

  let urls: string[]
  if (paths.length > 0) {
    urls = paths.map((p) => new URL(p, SITE).toString())
  } else if (all || since) {
    const entries = await readSitemap()
    urls = entries
      .filter((e) => all || (e.lastmod !== undefined && Date.parse(e.lastmod) >= Date.parse(since!)))
      .map((e) => e.url)
  } else {
    throw new Error('Say which pages: paths, --since <date> or --all')
  }

  console.log(`${urls.length} URL(s):`)
  for (const u of urls) console.log(`  ${u}`)
  if (urls.length === 0) return
  if (!send) {
    console.log('\nDry run. Add --send to submit them.')
    return
  }
  const result = await submitToIndexNow(urls)
  console.log(`\nIndexNow: ${result.status} ${result.meaning}`)
  if (result.status >= 300) process.exitCode = 1
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
