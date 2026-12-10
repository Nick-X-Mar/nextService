import CarDetailsPage from './components/CarDetailsPage'
import { SITE_URL } from '@/lib/site-url'

export default function Page() {
  return <CarDetailsPage />
}

export const metadata = {
  title: 'Στοιχεία Αυτοκινήτου',
  description: 'Εισάγετε τα στοιχεία του αυτοκινήτου σας για να βρείτε τον κατάλληλο επαγγελματία',
  robots: { index: false, follow: false },
  // The link people paste to say "send your request here". With no share tags
  // of its own it showed without a picture: see the note on /app/.
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/car-details/`,
    siteName: 'NextService',
    locale: 'el_GR',
    title: 'Στείλε αίτημα και πάρε προσφορές | NextService',
    images: [{ url: `${SITE_URL}/opengraph-image/`, width: 1200, height: 630, alt: 'NextService', type: 'image/png' }],
  },
}
