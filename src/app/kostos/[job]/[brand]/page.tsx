import Link from 'next/link'
import { notFound } from 'next/navigation'
import { graphJsonLd, jsonLdScript, faqJsonLd } from '@/lib/seo'
import {
  QUOTES_PERIOD,
  formBrand,
  getCatalog,
  getCatalogBrand,
  modelYears,
  modelsLabel,
  quotesLabel,
  type CatalogBrandEntry,
  type CatalogJobEntry,
} from '@/lib/price-catalog'
import { PLUS_VAT } from '@/utils/vat'
import {
  ModelTable,
  OWN_CAR_FAQ,
  PriceCrumbs,
  PriceCta,
  PriceFaq,
  PriceLinks,
  PriceNote,
  QuoteTable,
  VAT_FAQ,
  type PriceFaqItem,
} from '../../components/PriceParts'
import { HOME_CRUMB, PRICES_CRUMB, crumbsJsonLd, fitDescription, priceMetadata, pricePageJsonLd } from '../../price-seo'

interface PageProps {
  params: Promise<{ job: string; brand: string }>
}

export const dynamicParams = false

export function generateStaticParams() {
  return getCatalog().flatMap((entry) =>
    entry.brands.filter((brand) => brand.hasPage).map((brand) => ({ job: entry.job.slug, brand: brand.slug }))
  )
}

const pathOf = (entry: CatalogJobEntry, brand: CatalogBrandEntry) => `/kostos/${entry.job.slug}/${brand.slug}/`
const titleOf = (entry: CatalogJobEntry, brand: CatalogBrandEntry) =>
  `${entry.job.name} ${brand.name}: τιμές από ${brand.from}€ ${PLUS_VAT}`

/** "Yaris από 161€", the brand's models in the page's own order. */
const modelExamples = (brand: CatalogBrandEntry) => brand.models.map((model) => `${model.name} από ${model.from}€`)

export async function generateMetadata({ params }: PageProps) {
  const { job, brand: brandSlug } = await params
  const found = getCatalogBrand(job, brandSlug)
  if (!found) return {}
  const { entry, brand } = found
  return priceMetadata({
    title: titleOf(entry, brand),
    description: fitDescription(
      `${quotesLabel(brand.quoteCount)} συνεργείων για ${entry.job.phrase} σε ${brand.name}:`,
      modelExamples(brand).slice(0, 4),
      'Πραγματικές τιμές ανά έτος και κινητήρα, χωρίς ΦΠΑ.'
    ),
    path: pathOf(entry, brand),
  })
}

function buildFaqs(entry: CatalogJobEntry, brand: CatalogBrandEntry): PriceFaqItem[] {
  const cheapest = brand.models.find((model) => model.from === brand.from)
  return [
    {
      question: `Πόσο κοστίζει η ${entry.job.phrase} σε ${brand.name};`,
      answer:
        `Στις ${quotesLabel(brand.quoteCount)} που έδωσαν συνεργεία μέσω NextService για ${brand.name} την περίοδο ${QUOTES_PERIOD}, η χαμηλότερη ήταν ${brand.from}€ ${PLUS_VAT}` +
        `${cheapest ? `, για ${brand.name} ${cheapest.name}` : ''}. Ανά μοντέλο: ${modelExamples(brand).slice(0, 6).join(', ')}, όλα χωρίς ΦΠΑ.`,
    },
    {
      question: `Ισχύουν αυτές οι τιμές για το δικό μου ${brand.name};`,
      answer: `Είναι τιμές που δόθηκαν σε άλλους πελάτες, για το δικό τους ${brand.name}, και δείχνουν πού κινείται το κόστος. ${entry.job.priceFactors} Για το δικό σου ισχύει μόνο η προσφορά που θα πάρεις στο αίτημά σου.`,
    },
    VAT_FAQ,
    OWN_CAR_FAQ,
  ]
}

export default async function BrandPricesPage({ params }: PageProps) {
  const { job: jobSlug, brand: brandSlug } = await params
  const found = getCatalogBrand(jobSlug, brandSlug)
  if (!found) notFound()

  const { entry, brand } = found
  const { job } = entry
  const path = pathOf(entry, brand)
  const jobPath = `/kostos/${job.slug}/`
  const crumbs = [HOME_CRUMB, PRICES_CRUMB, { name: job.name, path: jobPath }, { name: brand.name, path }]
  const faqs = buildFaqs(entry, brand)
  // A model with a page of its own has its quotes there; the rest are listed here.
  const listedHere = brand.models.filter((model) => !model.hasPage)
  const otherBrands = entry.brands.filter((other) => other.hasPage && other.slug !== brand.slug)

  return (
    <>
      <script
        {...jsonLdScript(
          graphJsonLd([pricePageJsonLd({ name: titleOf(entry, brand), path }), crumbsJsonLd(crumbs), faqJsonLd(faqs)])
        )}
      />

      <div className="min-h-screen bg-surface pb-16">
        <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
          <PriceCrumbs crumbs={crumbs} />

          <header className="mb-8">
            <h1 className="text-3xl font-black tracking-tight text-on-surface sm:text-5xl">
              {job.name} <span className="text-primary">{brand.name}</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-secondary">
              {quotesLabel(brand.quoteCount)} συνεργείων για {job.phrase} σε {modelsLabel(brand.models.length)}{' '}
              {brand.name}, από <strong className="text-on-surface">{brand.from}€ {PLUS_VAT}</strong>.
            </p>
            <div className="mt-6">
              <PriceCta
                label={`Ζήτα προσφορά για το δικό σου ${brand.name}`}
                category={job.category}
                brand={formBrand(brand)}
              />
            </div>
          </header>

          <PriceNote />

          <section className="mt-12">
            <h2 className="mb-4 text-2xl font-bold tracking-tight text-on-surface">Τιμές ανά μοντέλο {brand.name}</h2>
            <ModelTable
              models={brand.models}
              jobSlug={job.slug}
              caption={`${job.name} ${brand.name}: προσφορές ανά μοντέλο`}
            />
            {brand.models.some((model) => model.hasPage) && (
              <p className="mt-3 text-sm text-on-surface-variant">
                Όπου το μοντέλο είναι σύνδεσμος, η σελίδα του έχει κάθε προσφορά με έτος και κινητήρα.
              </p>
            )}
          </section>

          {listedHere.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-4 text-2xl font-bold tracking-tight text-on-surface">Οι προσφορές μία προς μία</h2>
              <div className="space-y-6">
                {listedHere.map((model) => (
                  <div key={model.slug}>
                    <h3 className="mb-2 text-lg font-bold text-on-surface">
                      {brand.name} {model.name}
                    </h3>
                    <QuoteTable
                      quotes={model.quotes}
                      caption={`${job.name} ${brand.name} ${model.name}${modelYears(model) ? ` (${modelYears(model)})` : ''}: προσφορές συνεργείων`}
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="mt-12">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">Τι αλλάζει την τιμή</h2>
            <p className="text-base leading-relaxed text-secondary">{job.what}</p>
            <p className="mt-3 text-base leading-relaxed text-secondary">{job.priceFactors}</p>
            <p className="mt-3 text-base leading-relaxed text-secondary">
              Οι τιμές για όλες τις μάρκες είναι στη σελίδα{' '}
              <Link href={jobPath} className="font-bold text-primary underline-offset-2 hover:underline">
                {job.name}: κόστος ανά μοντέλο
              </Link>
              .
            </p>
          </section>

          <PriceFaq faqs={faqs} />

          <PriceLinks
            title={`${job.name} σε άλλες μάρκες`}
            links={otherBrands.map((other) => ({ label: other.name, href: `/kostos/${job.slug}/${other.slug}/` }))}
          />
        </div>
      </div>
    </>
  )
}
