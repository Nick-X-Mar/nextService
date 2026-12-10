import type { Metadata } from 'next'
import LandingPage from './landing-page/LandingPage'
import { collectFaqItems, getSitePage } from '@/lib/site-content'
import { getAllOffers } from '@/lib/offers'
import { toPlainText } from '@/components/content/RichText'
import { SITE_URL } from '@/lib/site-url'
import { faqJsonLd, graphJsonLd, jsonLdScript } from '@/lib/seo'

export const metadata: Metadata = {
  alternates: { canonical: `${SITE_URL}/` },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/`,
    siteName: 'NextService',
    locale: 'el_GR',
    title: 'NextService — Βρες συνεργείο αυτοκινήτου με την καλύτερη τιμή',
    description:
      'Στείλε δωρεάν αίτημα service και πάρε προσφορές από συνεργεία της περιοχής σου. Δες πραγματικές τιμές από ολοκληρωμένες εργασίες σε service, συμπλέκτη και φανοποιεία.',
    // Trailing slash required — without it, Next.js generates a URL that
    // 308-redirects and Facebook/Messenger crawlers don't follow OG image
    // redirects (preview shows the link with no image).
    images: [
      {
        url: `${SITE_URL}/opengraph-image/`,
        width: 1200,
        height: 630,
        alt: 'NextService',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NextService — Βρες συνεργείο αυτοκινήτου με την καλύτερη τιμή',
    description: 'Στείλε δωρεάν αίτημα service και πάρε προσφορές από συνεργεία της περιοχής σου.',
    images: [`${SITE_URL}/opengraph-image/`],
  },
}

/**
 * Static, regenerated at most every minute — like the other admin-editable
 * pages. Without it the page was built once per deploy, so the homepage FAQ
 * (admin → Περιεχόμενο → Αρχική) never changed on the live site.
 */
export const revalidate = 60

// Organization + WebSite are emitted site-wide from the root layout.
export default async function Home() {
  // The FAQ schema follows the FAQ the page shows — the admin's copy, not the
  // shipped one — so the two never disagree. Markup is stripped for it.
  // The jobs too: the HTML used to carry the five that ship in offers.json, and
  // the browser swapped in the admin's afterwards — so a search engine or an AI
  // crawler read other jobs, titles and prices than a visitor saw.
  const [page, offers] = await Promise.all([getSitePage('home-faq'), getAllOffers()])
  const items = collectFaqItems(page.blocks).map((item) => ({
    question: toPlainText(item.question),
    answer: toPlainText(item.answer),
  }))
  return (
    <>
      <script {...jsonLdScript(graphJsonLd([faqJsonLd(items)]))} />
      <LandingPage offers={offers} />
    </>
  )
}
