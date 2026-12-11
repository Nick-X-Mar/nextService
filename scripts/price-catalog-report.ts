/**
 * What the public price pages (/kostos/) say, and what they are drawn from.
 *
 * Usage:
 *   npx tsx scripts/price-catalog-report.ts
 *
 * Prints each job's «συνήθως από» next to the lowest, median and highest quote
 * it comes from, the brands and models that have a figure, and the dataset keys
 * the allowlist (src/data/price-catalog-cars.ts) names no model for. Run it
 * after rebuilding src/data/price-examples.json: a new spelling of a known
 * model shows up here, and is added to that model's `keys` by hand.
 */
import { CATALOG_BRANDS } from '../src/data/price-catalog-cars'
import { EXAMPLES } from '../src/lib/price-lookup'
import { catalogPaths, getCatalog, modelsOf } from '../src/lib/price-catalog'

for (const entry of getCatalog()) {
  const quotes = EXAMPLES.filter((e) => e.c === entry.job.category)
  const prices = quotes.map((e) => e.p).sort((a, b) => a - b)
  console.log(
    `\n${entry.job.name}: συνήθως από ${entry.from}€ — ${quotes.length} προσφορές, ` +
    `ελάχιστη ${prices[0]}€, διάμεσος ${prices[Math.floor(prices.length / 2)]}€, μέγιστη ${prices[prices.length - 1]}€`
  )
  if (!entry.job.byCar) continue

  console.log(`  Μάρκες: ${entry.brands.map((b) => `${b.name} ${b.from}€ (${b.quoteCount})`).join(', ')}`)
  console.log(`  Μοντέλα: ${modelsOf(entry).map((m) => `${m.brandName} ${m.name} ${m.from}€ (${m.quoteCount})`).join(', ')}`)

  const unlisted = new Map<string, { labels: Set<string>; count: number }>()
  for (const e of quotes) {
    if (CATALOG_BRANDS[e.b]?.models.some((model) => model.keys.includes(e.m))) continue
    const key = `${e.b} / ${e.m || '(κενό)'}`
    const row = unlisted.get(key) ?? { labels: new Set<string>(), count: 0 }
    row.labels.add(`${e.bl} ${e.ml}`.trim())
    row.count++
    unlisted.set(key, row)
  }
  console.log(`  Χωρίς μοντέλο στη λίστα (${[...unlisted.values()].reduce((n, r) => n + r.count, 0)} προσφορές):`)
  for (const [key, row] of [...unlisted].sort()) {
    console.log(`    ${key} ×${row.count}  ← ${[...row.labels].join(' | ')}`)
  }
}

console.log(`\nΣύνολο σελίδων: ${catalogPaths().length}`)
