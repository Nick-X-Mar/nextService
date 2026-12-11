import type { MetadataRoute } from 'next'
import { getAllOffers } from '@/lib/offers'
import { getAllAreas } from '@/lib/site-content'
import { QUOTES_DATE, catalogPaths } from '@/lib/price-catalog'
import { SITE_URL } from '@/lib/site-url'

/**
 * Deployment date of the content on the static pages. Bump this when a page's
 * copy actually changes.
 *
 * Never use `new Date()` here: a sitemap that reports every URL as modified at
 * crawl time is telling Google the whole site changed on every visit, which
 * Google responds to by ignoring `lastModified` for the domain entirely.
 */
const CONTENT_LAST_MODIFIED = new Date('2026-11-03')

/**
 * Hot deals are edited through the admin panel, so `updatedAt` is only as
 * trustworthy as whatever wrote it. `new Date('not-a-date').toISOString()`
 * throws a RangeError, and Next serialises `lastModified` for every entry —
 * so one malformed record would take the entire sitemap down with a 500.
 */
function safeDate(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? fallback : parsed
}

// Rebuilt hourly, and on every admin hot-deal write (`revalidateOfferPages()`):
// without a window it was built once per deploy, so a deal added in the admin
// stayed out of the sitemap until the next one.
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${SITE_URL}/locations/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${SITE_URL}/register-professional/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${SITE_URL}/faq/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/about/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${SITE_URL}/contact/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${SITE_URL}/privacy/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/terms/`, lastModified: CONTENT_LAST_MODIFIED, changeFrequency: 'yearly', priority: 0.3 },
  ]

  // `/login/` is intentionally absent — it's a utility page carrying `noindex`.

  // Read from the same place the pages do. Reading the static module instead
  // would silently drop any area the CMS knows about but the bundle does not.
  const areas = await getAllAreas()
  const areaRoutes: MetadataRoute.Sitemap = areas.map((a) => ({
    url: `${SITE_URL}/location/${a.slug}/`,
    lastModified: CONTENT_LAST_MODIFIED,
    changeFrequency: 'monthly' as const,
    priority: 0.8,
  }))

  let offerRoutes: MetadataRoute.Sitemap = []
  try {
    const offers = await getAllOffers()
    offerRoutes = offers.map((o) => ({
      url: `${SITE_URL}/offer/${o.slug}/`,
      lastModified: safeDate(o.updatedAt, CONTENT_LAST_MODIFIED),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    }))
  } catch {
    // If offer loading fails, keep sitemap valid with static routes only
  }

  // The price pages change only when the dataset is rebuilt, and are dated by it.
  const priceRoutes: MetadataRoute.Sitemap = catalogPaths().map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: safeDate(QUOTES_DATE, CONTENT_LAST_MODIFIED),
    changeFrequency: 'monthly' as const,
    // The index and the jobs' pages lead; a brand's or a model's page is one level down.
    priority: path.split('/').length <= 4 ? 0.8 : 0.6,
  }))

  return [...staticRoutes, ...areaRoutes, ...offerRoutes, ...priceRoutes]
}
