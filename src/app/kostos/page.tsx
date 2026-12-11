import Link from 'next/link'
import Icon from '@/components/ui/Icon'
import PlusVat from '@/components/PlusVat'
import { graphJsonLd, jsonLdScript, faqJsonLd } from '@/lib/seo'
import { SITE_URL } from '@/lib/site-url'
import { QUOTES_PERIOD, getCatalog, modelsLabel, quotesLabel } from '@/lib/price-catalog'
import { OWN_CAR_FAQ, PriceCrumbs, PriceCta, PriceFaq, PriceNote, VAT_FAQ, type PriceFaqItem } from './components/PriceParts'
import { HOME_CRUMB, PRICES_CRUMB, crumbsJsonLd, priceMetadata, pricePageJsonLd } from './price-seo'

/**
 * /kostos/ — what a job costs, from the quotes garages really gave.
 *
 * The pages under it are built from src/data/price-examples.json (see
 * src/lib/price-catalog.ts), a file of the build, so all of them are static.
 */
const PATH = '/kostos/'
const TITLE = 'Κόστος εργασιών συνεργείου: τιμές από πραγματικές προσφορές'

const catalog = getCatalog()
const totalQuotes = catalog.reduce((n, entry) => n + entry.quoteCount, 0)
const jobPhrases = catalog.map((entry) => entry.job.phrase).join(' ή ')

export const metadata = priceMetadata({
  title: TITLE,
  description: `Πόσο κοστίζει η ${jobPhrases} στο αυτοκίνητό σου: ${totalQuotes} προσφορές συνεργείων ανά μοντέλο, έτος και κινητήρα, χωρίς ΦΠΑ.`,
  path: PATH,
})

const faqs: PriceFaqItem[] = [
  {
    question: 'Από πού είναι οι τιμές;',
    answer: `Από τις προσφορές που έδωσαν συνεργεία σε πελάτες του NextService την περίοδο ${QUOTES_PERIOD}. Για κάθε αίτημα γράφουμε τη χαμηλότερη προσφορά που πήρε ο πελάτης, μαζί με το μοντέλο, το έτος και τον κινητήρα του αυτοκινήτου του.`,
  },
  {
    question: 'Είναι τιμοκατάλογος;',
    answer:
      'Όχι. Είναι τιμές που δόθηκαν τότε, για εκείνα τα αυτοκίνητα, και δείχνουν πού κινείται το κόστος. Για το δικό σου αυτοκίνητο ισχύει μόνο η προσφορά που θα πάρεις στο αίτημά σου.',
  },
  {
    question: 'Γιατί δεν βλέπω το αυτοκίνητό μου;',
    answer:
      'Γράφουμε τιμή μόνο όπου υπάρχει πραγματική προσφορά για το μοντέλο· δεν υπολογίζουμε τιμές για όσα λείπουν. Στείλε αίτημα και θα πάρεις προσφορά για το δικό σου.',
  },
  VAT_FAQ,
  OWN_CAR_FAQ,
]

export default function PricesPage() {
  const crumbs = [HOME_CRUMB, PRICES_CRUMB]
  const itemList = {
    '@type': 'ItemList',
    '@id': `${SITE_URL}${PATH}#itemlist`,
    name: TITLE,
    itemListElement: catalog.map((entry, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: entry.job.name,
      url: `${SITE_URL}/kostos/${entry.job.slug}/`,
    })),
  }

  return (
    <>
      <script
        {...jsonLdScript(
          graphJsonLd([pricePageJsonLd({ name: TITLE, path: PATH }), itemList, crumbsJsonLd(crumbs), faqJsonLd(faqs)])
        )}
      />

      <div className="min-h-screen bg-surface pb-16">
        <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
          <PriceCrumbs crumbs={crumbs} />

          <header className="mb-8">
            <h1 className="text-3xl font-black tracking-tight text-on-surface sm:text-5xl">
              Πόσο κοστίζει μια δουλειά στο <span className="text-primary">συνεργείο</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-secondary">
              Τιμές από {totalQuotes} προσφορές που έδωσαν συνεργεία σε πελάτες του NextService, ανά
              εργασία, μοντέλο, έτος και κινητήρα. Καμία δεν είναι υπολογισμένη: κάθε τιμή είναι μια
              προσφορά που δόθηκε.
            </p>
          </header>

          <ul className="grid gap-4 sm:grid-cols-2">
            {catalog.map((entry) => (
              <li key={entry.job.slug}>
                <Link
                  href={`/kostos/${entry.job.slug}/`}
                  className="block h-full rounded-xl border border-outline-variant/10 bg-surface-container-lowest p-6 shadow-[0_4px_24px_rgba(27,28,28,0.04)] transition-all duration-300 hover:shadow-2xl hover:shadow-on-surface/5"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <Icon name={entry.job.icon} size="sm" className="text-primary" />
                    <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-on-surface-variant">
                      {quotesLabel(entry.quoteCount)} · {modelsLabel(entry.modelCount)}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-on-surface">{entry.job.name}</h2>
                  <p className="mt-2 text-sm text-secondary">
                    από <strong className="text-2xl font-black text-primary">{entry.from}€</strong>
                    <PlusVat className="text-on-surface-variant" />
                  </p>
                  <p className="mt-3 text-xs text-on-surface-variant">
                    {entry.brands.slice(0, 5).map((brand) => brand.name).join(' · ')}
                    {entry.brands.length > 5 && ` + ${entry.brands.length - 5} ακόμη`}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-8">
            <PriceNote />
          </div>

          <section className="mt-12">
            <h2 className="text-2xl font-bold tracking-tight text-on-surface">Άλλη δουλειά ή άλλο αυτοκίνητο;</h2>
            <p className="mb-5 mt-2 text-base leading-relaxed text-secondary">
              Για ό,τι δεν είναι εδώ, η τιμή έρχεται με την προσφορά: γράψε τι χρειάζεσαι και τα
              συνεργεία σου απαντούν για το δικό σου αυτοκίνητο.
            </p>
            <PriceCta label="Ζήτα προσφορά για το αυτοκίνητό σου" />
          </section>

          <PriceFaq faqs={faqs} />
        </div>
      </div>
    </>
  )
}
