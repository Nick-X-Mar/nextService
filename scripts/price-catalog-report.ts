/**
 * What the public price pages (/kostos/) are made of, and what stays out of them.
 *
 * Usage:
 *   npx tsx scripts/price-catalog-report.ts
 *
 * Prints, for each job with pages, its quotes, brands, models and page count,
 * then every dataset key that the allowlist (src/data/price-catalog-cars.ts)
 * does not name — the quotes that are not published. Run it after rebuilding
 * src/data/price-examples.json: a new spelling of a known model shows up here,
 * and is added to that model's `keys` by hand.
 */
import { CATALOG_BRANDS } from '../src/data/price-catalog-cars'
import { EXAMPLES } from '../src/lib/price-lookup'
import { catalogPaths, getCatalog } from '../src/lib/price-catalog'

for (const entry of getCatalog()) {
  const inDataset = EXAMPLES.filter((e) => e.c === entry.job.category)
  const brandPages = entry.brands.filter((b) => b.hasPage).length
  const modelPages = entry.brands.flatMap((b) => b.models).filter((m) => m.hasPage).length
  console.log(
    `\n${entry.job.name}: ${entry.quoteCount} από ${inDataset.length} προσφορές δημοσιεύονται, ` +
    `${entry.brands.length} μάρκες, ${entry.modelCount} μοντέλα, από ${entry.from}€ — ` +
    `${brandPages} σελίδες μάρκας, ${modelPages} σελίδες μοντέλου`
  )

  const unlisted = new Map<string, { labels: Set<string>; count: number }>()
  for (const e of inDataset) {
    const listed = CATALOG_BRANDS[e.b]?.models.some((model) => model.keys.includes(e.m))
    if (listed) continue
    const key = `${e.b} / ${e.m || '(κενό)'}`
    const row = unlisted.get(key) ?? { labels: new Set<string>(), count: 0 }
    row.labels.add(`${e.bl} ${e.ml}`.trim())
    row.count++
    unlisted.set(key, row)
  }
  console.log(`  Εκτός λίστας (${[...unlisted.values()].reduce((n, r) => n + r.count, 0)} προσφορές):`)
  for (const [key, row] of [...unlisted].sort()) {
    console.log(`    ${key} ×${row.count}  ← ${[...row.labels].join(' | ')}`)
  }
}

console.log(`\nΣύνολο σελίδων: ${catalogPaths().length}`)
