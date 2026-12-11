import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site-url'
import { ORGANIZATION_ID, breadcrumbJsonLd } from '@/lib/seo'
import { QUOTES_DATE } from '@/lib/price-catalog'

/** A step of a price page's breadcrumb: the last one is the page itself. */
export interface PriceCrumb {
  name: string
  /** Path with its trailing slash. */
  path: string
}

export const HOME_CRUMB: PriceCrumb = { name: 'Αρχική', path: '/' }
export const PRICES_CRUMB: PriceCrumb = { name: 'Κόστος εργασιών', path: '/kostos/' }

/** A results page cuts a description at about 160 characters. */
export const DESCRIPTION_LIMIT = 160

/**
 * `lead` plus as many of `extras` as fit a results page, then `tail`. The
 * extras are the page's own examples ("Yaris από 161€"), so a long list is cut
 * at a whole item and never mid-word.
 */
export function fitDescription(lead: string, extras: string[], tail: string): string {
  let kept = extras
  const build = () => [lead, kept.length ? `${kept.join(', ')}.` : '', tail].filter(Boolean).join(' ')
  while (kept.length > 0 && build().length > DESCRIPTION_LIMIT) kept = kept.slice(0, -1)
  return build()
}

export function priceMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = `${SITE_URL}${path}`
  // The address with its trailing slash: the file-convention image redirects,
  // and Facebook and Messenger do not follow a redirect for a preview's picture.
  const image = `${SITE_URL}/opengraph-image/`
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      siteName: 'NextService',
      locale: 'el_GR',
      title: `${title} | NextService`,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title, type: 'image/png' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | NextService`,
      description,
      images: [image],
    },
  }
}

/** The page's own node: what it is about and how old its figures are. */
export function pricePageJsonLd({ name, path }: { name: string; path: string }) {
  const url = `${SITE_URL}${path}`
  return {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name,
    inLanguage: 'el-GR',
    publisher: { '@id': ORGANIZATION_ID },
    dateModified: QUOTES_DATE,
  }
}

export const crumbsJsonLd = (crumbs: PriceCrumb[]) =>
  breadcrumbJsonLd(crumbs.map((c) => ({ name: c.name, url: `${SITE_URL}${c.path}` })))
