import { notFound } from 'next/navigation'
import { graphJsonLd, jsonLdScript, faqJsonLd } from '@/lib/seo'
import {
  QUOTES_PERIOD,
  getCatalog,
  getCatalogJob,
  modelsOf,
  quotesLabel,
  type CatalogFaq,
  type CatalogJobEntry,
} from '@/lib/price-catalog'
import { PLUS_VAT } from '@/utils/vat'
import {
  BrandTable,
  Guide,
  OWN_CAR_FAQ,
  PriceCrumbs,
  PriceCta,
  PriceFaq,
  PriceLinks,
  PriceNote,
  TypicalPrice,
  VAT_FAQ,
} from '../components/PriceParts'
import { HOME_CRUMB, PRICES_CRUMB, crumbsJsonLd, fitDescription, priceMetadata, pricePageJsonLd } from '../price-seo'

interface PageProps {
  params: Promise<{ job: string }>
}

// The catalogue is a file of the build: every page exists then, and nothing else does.
export const dynamicParams = false

export function generateStaticParams() {
  return getCatalog().map((entry) => ({ job: entry.job.slug }))
}

const pathOf = (entry: CatalogJobEntry) => `/kostos/${entry.job.slug}/`
const titleOf = (entry: CatalogJobEntry) => `${entry.job.name}: κόστος συνήθως από ${entry.from}€ ${PLUS_VAT}`
const jobWithAlias = (entry: CatalogJobEntry) =>
  entry.job.alias ? `${entry.job.phrase} (${entry.job.alias})` : entry.job.phrase

/** "Toyota Yaris από 200€", the job's most-quoted models. */
const modelExamples = (entry: CatalogJobEntry, count: number) =>
  modelsOf(entry).slice(0, count).map((model) => `${model.brandName} ${model.name} από ${model.from}€`)

export async function generateMetadata({ params }: PageProps) {
  const entry = getCatalogJob((await params).job)
  if (!entry) return {}
  return priceMetadata({
    title: titleOf(entry),
    description: fitDescription(
      `Η ${jobWithAlias(entry)} κοστίζει συνήθως από ${entry.from}€ ${PLUS_VAT}, από ${quotesLabel(entry.quoteCount)} συνεργείων.`,
      modelExamples(entry, 2),
      'Τι αλλάζει την τιμή και τι να προσέξεις.'
    ),
    path: pathOf(entry),
  })
}

function buildFaqs(entry: CatalogJobEntry): CatalogFaq[] {
  const examples = modelExamples(entry, 5)
  return [
    {
      question: `Πόσο κοστίζει η ${entry.job.phrase};`,
      answer:
        `Συνήθως από ${entry.from}€ ${PLUS_VAT}: τόσο ή περισσότερο ήταν τουλάχιστον τρεις στις τέσσερις από τις ${quotesLabel(entry.quoteCount)} που έδωσαν συνεργεία μέσω NextService την περίοδο ${QUOTES_PERIOD}.` +
        (examples.length ? ` Ανά μοντέλο, συνήθως: ${examples.join(', ')}, όλα χωρίς ΦΠΑ.` : '') +
        ' Για το δικό σου αυτοκίνητο ισχύει η προσφορά που θα πάρεις στο αίτημά σου.',
    },
    { question: 'Γιατί δεν είναι ίδια η τιμή για όλους;', answer: entry.job.priceFactors },
    ...entry.job.faqs,
    VAT_FAQ,
    OWN_CAR_FAQ,
  ]
}

export default async function JobPricesPage({ params }: PageProps) {
  const entry = getCatalogJob((await params).job)
  if (!entry) notFound()

  const { job } = entry
  const path = pathOf(entry)
  const crumbs = [HOME_CRUMB, PRICES_CRUMB, { name: job.name, path }]
  const faqs = buildFaqs(entry)
  const otherJobs = getCatalog().filter((other) => other.job.slug !== job.slug)

  return (
    <>
      <script
        {...jsonLdScript(
          graphJsonLd([pricePageJsonLd({ name: titleOf(entry), path }), crumbsJsonLd(crumbs), faqJsonLd(faqs)])
        )}
      />

      <div className="min-h-screen bg-surface pb-16">
        <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
          <PriceCrumbs crumbs={crumbs} />

          <header className="mb-8">
            <h1 className="text-3xl font-black tracking-tight text-on-surface sm:text-5xl">
              Πόσο κοστίζει η <span className="text-primary">{job.phrase}</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-secondary">
              Το ποσό από το οποίο ξεκινούν συνήθως οι προσφορές των συνεργείων για {jobWithAlias(entry)},
              και όσα αξίζει να ξέρεις πριν ζητήσεις τη δική σου.
            </p>
          </header>

          <TypicalPrice from={entry.from} quoteCount={entry.quoteCount} />

          <div className="mt-6">
            <PriceCta label="Ζήτα προσφορά για το αυτοκίνητό σου" category={job.category} />
          </div>

          <div className="mt-8">
            <PriceNote />
          </div>

          {entry.brands.length > 0 && (
            <section className="mt-12">
              <h2 className="text-2xl font-bold tracking-tight text-on-surface">Ανά μάρκα και μοντέλο</h2>
              <p className="mb-4 mt-2 text-sm text-on-surface-variant">
                Ποσό γράφουμε μόνο όπου οι προσφορές είναι αρκετές για να λέγεται «συνήθως». Αν το
                αυτοκίνητό σου δεν είναι εδώ, η τιμή του έρχεται με την προσφορά.
              </p>
              <BrandTable
                brands={entry.brands}
                jobSlug={job.slug}
                caption={`${job.name}: από πόσο ξεκινούν συνήθως οι προσφορές, ανά μάρκα και μοντέλο`}
              />
            </section>
          )}

          <section className="mt-12">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">Τι αλλάζει την τιμή</h2>
            <p className="text-base leading-relaxed text-secondary">{job.priceFactors}</p>
          </section>

          <Guide sections={job.guide} />

          <section className="mt-12">
            <PriceCta label="Ζήτα προσφορά για το αυτοκίνητό σου" category={job.category} />
          </section>

          <PriceFaq faqs={faqs} />

          <PriceLinks
            title="Άλλες εργασίες"
            links={otherJobs.map((other) => ({ label: other.job.name, href: `/kostos/${other.job.slug}/` }))}
          />
        </div>
      </div>
    </>
  )
}
