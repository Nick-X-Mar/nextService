import HeroSection from './components/HeroSection'
import OffersSection from './components/OffersSection'
import FAQSection from './components/FAQSection'
import type { Offer } from '@/lib/offers'
import roadMobileAvif from '../../../public/images/home/road-mobile.avif'
import roadMobileWebp from '../../../public/images/home/road-mobile.webp'
import roadDesktopAvif from '../../../public/images/home/road-desktop.avif'
import roadDesktopWebp from '../../../public/images/home/road-desktop.webp'

export default function LandingPage({ offers }: { offers: Offer[] }) {
  return (
    <div className="relative landing-page overflow-x-hidden">
      {/* Single fixed background image for the entire page */}
      <div className="fixed inset-0 -z-10">
        {/* Encoded at the size each screen shows (720px wide on a phone), AVIF
            first: 71 KB on a phone where the old WebP was 330 KB. The files are
            imported, so the build serves them under a hashed name that a
            browser keeps for a year (public/ itself is served with max-age=5),
            and a replaced picture gets a new address by itself. */}
        <picture>
          <source media="(max-width: 767px)" srcSet={roadMobileAvif.src} type="image/avif" />
          <source media="(max-width: 767px)" srcSet={roadMobileWebp.src} type="image/webp" />
          <source srcSet={roadDesktopAvif.src} type="image/avif" />
          {/* The homepage's largest paint: fetched first, ahead of the scripts. */}
          <img
            src={roadDesktopWebp.src}
            alt=""
            fetchPriority="high"
            className="w-full h-full object-cover"
          />
        </picture>
        {/* Dark overlay across entire background */}
        <div className="absolute inset-0 bg-black/30" />
      </div>
      {/* Server-rendered: its useSearchParams sits behind a boundary of its
          own inside HeroSection, so the h1 and the categories are in the HTML. */}
      <HeroSection />
      <OffersSection initialOffers={offers} />
      <FAQSection />
    </div>
  )
}
