/**
 * The public price pages (/kostos/): the quotes of price-examples.json, grouped
 * by job, brand and model.
 *
 * Every number on those pages is one real quote. A row of the dataset is the
 * lowest quote one customer got from the garages for one job on their own car
 * (`Math.min` over the garages' lines, scripts/build-price-examples.ts), net of
 * VAT. Nothing here is averaged, estimated or filled in: a model's "από" is
 * the lowest of its quotes, and a car with no quote has no page. The same rule
 * as the estimate in the request form (src/lib/price-lookup.ts), for the same
 * reason — a customer can ask where a price came from.
 *
 * Names come from the allowlist in src/data/price-catalog-cars.ts, never from
 * the dataset's hand-typed labels.
 */
import dataset from '@/data/price-examples.json'
import { CATALOG_BRANDS } from '@/data/price-catalog-cars'
import { EXAMPLES } from '@/lib/price-lookup'

/** A job with pages of its own. A new one is a new entry, once its quotes are worth a page. */
export interface CatalogJob {
  /** The request-form category whose quotes these are. */
  category: string
  /** URL segment. */
  slug: string
  /** The job as people search for it. */
  name: string
  /** The same, inside a sentence. */
  phrase: string
  /** What else people call it, for the lead and the description. */
  alias?: string
  icon: string
  /** What the job is, in a sentence. */
  what: string
  /** Why the price is not the same on every car. */
  priceFactors: string
}

export const CATALOG_JOBS: CatalogJob[] = [
  {
    category: 'symplektis',
    slug: 'allagi-symplekti',
    name: 'Αλλαγή συμπλέκτη',
    phrase: 'αλλαγή συμπλέκτη',
    alias: 'σετ δίσκο πλατό',
    icon: 'settings',
    what: 'Στην αλλαγή συμπλέκτη αντικαθίσταται συνήθως ολόκληρο το σετ: δίσκος, πλατό και ρουλεμάν.',
    priceFactors:
      'Το σετ δεν κοστίζει το ίδιο σε κάθε αυτοκίνητο και η δουλειά δεν είναι η ίδια: στα τετρακίνητα χρειάζεται περισσότερη, και όπου πρέπει να αλλαχτεί και το βολάν διπλής μάζας ανεβαίνει το κόστος των ανταλλακτικών. Γι’ αυτό οι τιμές δίνονται ανά μοντέλο, έτος και κινητήρα και όχι ως μία τιμή για όλα.',
  },
  {
    category: 'imantas',
    slug: 'allagi-imanta-xronismou',
    name: 'Αλλαγή ιμάντα χρονισμού',
    phrase: 'αλλαγή ιμάντα χρονισμού',
    icon: 'conveyor_belt',
    what: 'Στην αλλαγή ιμάντα χρονισμού αντικαθίστανται συνήθως ο ιμάντας και οι τεντωτήρες του, και συχνά η αντλία νερού.',
    priceFactors:
      'Ο κινητήρας καθορίζει πόση δουλειά χρειάζεται. Όπου ο ιμάντας δουλεύει μέσα στο λάδι, όπως στον 1.0 EcoBoost της Ford και στον 1.2 PureTech των Peugeot και Citroën, η αλλαγή είναι πολύ ακριβότερη από έναν ιμάντα που δουλεύει στεγνός. Γι’ αυτό οι τιμές δίνονται ανά μοντέλο, έτος και κινητήρα.',
  },
]

/** A brand or a model gets a page of its own from this many quotes. */
export const MIN_QUOTES_FOR_PAGE = 3

export interface CatalogQuote {
  /** Model year, when the sheet had one. */
  year: number | null
  cc: number | null
  fuel: string | null
  turbo: boolean
  fourByFour: boolean
  /** €, net of VAT. */
  price: number
}

export interface CatalogModelEntry {
  name: string
  slug: string
  brandName: string
  brandSlug: string
  /** Oldest model year first; quotes with no year last. */
  quotes: CatalogQuote[]
  /** The lowest quote. */
  from: number
  /** The highest quote. */
  to: number
  yearFrom: number | null
  yearTo: number | null
  hasPage: boolean
}

export interface CatalogBrandEntry {
  /** The dataset's brand key. */
  key: string
  name: string
  slug: string
  /** Most quotes first. */
  models: CatalogModelEntry[]
  quoteCount: number
  from: number
  hasPage: boolean
}

export interface CatalogJobEntry {
  job: CatalogJob
  /** Most quotes first. */
  brands: CatalogBrandEntry[]
  quoteCount: number
  modelCount: number
  from: number
}

/**
 * An engine size worth printing. The sheets' free text sometimes puts the head
 * of a phone number or a part number where the cc goes ("695"); only a Smart
 * really has an engine that small.
 */
const plausibleCc = (cc: number | null, brandKey: string): number | null =>
  cc !== null && (cc >= 750 || brandKey === 'smart') ? cc : null

const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

function buildJob(job: CatalogJob): CatalogJobEntry {
  const brands: CatalogBrandEntry[] = []

  for (const [key, brand] of Object.entries(CATALOG_BRANDS)) {
    const models: CatalogModelEntry[] = []
    for (const model of brand.models) {
      const quotes: CatalogQuote[] = EXAMPLES
        .filter((e) => e.c === job.category && e.b === key && model.keys.includes(e.m))
        .map((e) => ({
          year: e.y,
          cc: plausibleCc(e.cc, key),
          fuel: e.f,
          turbo: e.tb === true,
          fourByFour: e.x4 === true,
          price: e.p,
        }))
        .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.price - b.price)
      if (quotes.length === 0) continue

      const years = quotes.map((q) => q.year).filter((y): y is number => y !== null)
      const prices = quotes.map((q) => q.price)
      models.push({
        name: model.name,
        slug: model.slug ?? slugOf(model.name),
        brandName: brand.name,
        brandSlug: brand.slug,
        quotes,
        from: Math.min(...prices),
        to: Math.max(...prices),
        yearFrom: years.length ? Math.min(...years) : null,
        yearTo: years.length ? Math.max(...years) : null,
        hasPage: quotes.length >= MIN_QUOTES_FOR_PAGE,
      })
    }
    if (models.length === 0) continue

    models.sort((a, b) => b.quotes.length - a.quotes.length || a.name.localeCompare(b.name))
    const quoteCount = models.reduce((n, model) => n + model.quotes.length, 0)
    brands.push({
      key,
      name: brand.name,
      slug: brand.slug,
      models,
      quoteCount,
      from: Math.min(...models.map((model) => model.from)),
      hasPage: quoteCount >= MIN_QUOTES_FOR_PAGE,
    })
  }

  brands.sort((a, b) => b.quoteCount - a.quoteCount || a.name.localeCompare(b.name))
  return {
    job,
    brands,
    quoteCount: brands.reduce((n, brand) => n + brand.quoteCount, 0),
    modelCount: brands.reduce((n, brand) => n + brand.models.length, 0),
    from: Math.min(...brands.map((brand) => brand.from)),
  }
}

// The dataset is a file of the build, so the catalogue is built once per server.
const CATALOG: CatalogJobEntry[] = CATALOG_JOBS.map(buildJob).filter((entry) => entry.brands.length > 0)

export const getCatalog = (): CatalogJobEntry[] => CATALOG

export const getCatalogJob = (jobSlug: string): CatalogJobEntry | undefined =>
  CATALOG.find((entry) => entry.job.slug === jobSlug)

/** A brand that has a page under this job. */
export function getCatalogBrand(jobSlug: string, brandSlug: string) {
  const entry = getCatalogJob(jobSlug)
  const brand = entry?.brands.find((b) => b.slug === brandSlug && b.hasPage)
  return entry && brand ? { entry, brand } : undefined
}

/** A model that has a page under this job. */
export function getCatalogModel(jobSlug: string, brandSlug: string, modelSlug: string) {
  const entry = getCatalogJob(jobSlug)
  const brand = entry?.brands.find((b) => b.slug === brandSlug)
  const model = brand?.models.find((m) => m.slug === modelSlug && m.hasPage)
  return entry && brand && model ? { entry, brand, model } : undefined
}

/** The models with a page, most quotes first. */
export const modelsWithPages = (entry: CatalogJobEntry): CatalogModelEntry[] =>
  entry.brands
    .flatMap((brand) => brand.models)
    .filter((model) => model.hasPage)
    .sort((a, b) => b.quotes.length - a.quotes.length || a.from - b.from)

/** The same model's page under the other jobs, for the links between them. */
export function sameModelElsewhere(jobSlug: string, brandSlug: string, modelSlug: string) {
  return CATALOG.filter((entry) => entry.job.slug !== jobSlug).flatMap((entry) => {
    const found = getCatalogModel(entry.job.slug, brandSlug, modelSlug)
    return found ? [{ job: entry.job, model: found.model }] : []
  })
}

/** Every price page's path, with its trailing slash. */
export function catalogPaths(): string[] {
  const paths = ['/kostos/']
  for (const entry of CATALOG) {
    const base = `/kostos/${entry.job.slug}/`
    paths.push(base)
    for (const brand of entry.brands) {
      if (brand.hasPage) paths.push(`${base}${brand.slug}/`)
      for (const model of brand.models) {
        if (model.hasPage) paths.push(`${base}${brand.slug}/${model.slug}/`)
      }
    }
  }
  return paths
}

// ─────────────────────────────────────────────────────────── what the pages say about the data

/** The day the dataset was built from the sheets. */
export const QUOTES_DATE = dataset.generatedAt

/** The years the quotes were given in: the build keeps `yearsWindow` years back from that day. */
export const QUOTES_PERIOD = (() => {
  const year = new Date(QUOTES_DATE).getUTCFullYear()
  return `${year - dataset.yearsWindow}–${year}`
})()

const FUEL_LABELS: Record<string, string> = {
  petrol: 'βενζίνη',
  diesel: 'πετρέλαιο',
  lpg: 'υγραέριο',
  hybrid: 'υβριδικό',
  ev: 'ηλεκτρικό',
}

/** "1300 cc · βενζίνη · turbo", from whatever the sheet recorded; empty when it recorded nothing. */
export function engineLabel(quote: CatalogQuote): string {
  return [
    quote.cc ? `${quote.cc} cc` : '',
    quote.fuel ? FUEL_LABELS[quote.fuel] ?? '' : '',
    quote.turbo ? 'turbo' : '',
    quote.fourByFour ? '4x4' : '',
  ].filter(Boolean).join(' · ')
}

export const quotesLabel = (n: number) => (n === 1 ? '1 προσφορά' : `${n} προσφορές`)
export const modelsLabel = (n: number) => (n === 1 ? '1 μοντέλο' : `${n} μοντέλα`)

/** "1999–2014", "2008", or nothing when no quote of the model carried a year. */
export function modelYears(model: CatalogModelEntry): string {
  if (model.yearFrom === null || model.yearTo === null) return ''
  return model.yearFrom === model.yearTo ? `${model.yearFrom}` : `${model.yearFrom}–${model.yearTo}`
}

/**
 * The request form's own brand keys (CarBrandModelSelector's `carBrands`). A
 * brand it lists is handed over by key and opens in its picker; any other goes
 * as text and lands in the form's «Άλλο» field.
 */
const FORM_BRAND_KEYS = new Set([
  'toyota', 'volkswagen', 'bmw', 'mercedes', 'audi', 'ford', 'opel', 'peugeot', 'renault', 'nissan',
  'hyundai', 'kia', 'honda', 'mazda', 'suzuki', 'seat', 'skoda', 'fiat', 'alfaromeo', 'citroen',
  'mitsubishi', 'volvo', 'dacia', 'chevrolet',
])

export function formBrand(brand: CatalogBrandEntry): string {
  const key = brand.key === 'alfa' ? 'alfaromeo' : brand.key
  return FORM_BRAND_KEYS.has(key) ? key : brand.name
}
