import Link from 'next/link'
import { notFound } from 'next/navigation'
import { graphJsonLd, jsonLdScript, faqJsonLd } from '@/lib/seo'
import {
  QUOTES_PERIOD,
  engineLabel,
  formBrand,
  getCatalog,
  getCatalogModel,
  modelYears,
  quotesLabel,
  sameModelElsewhere,
  type CatalogJobEntry,
  type CatalogModelEntry,
} from '@/lib/price-catalog'
import { PLUS_VAT } from '@/utils/vat'
import {
  OWN_CAR_FAQ,
  PriceCrumbs,
  PriceCta,
  PriceFaq,
  PriceLinks,
  PriceNote,
  QuoteTable,
  VAT_FAQ,
  type PriceFaqItem,
} from '../../../components/PriceParts'
import { HOME_CRUMB, PRICES_CRUMB, crumbsJsonLd, fitDescription, priceMetadata, pricePageJsonLd } from '../../../price-seo'

interface PageProps {
  params: Promise<{ job: string; brand: string; model: string }>
}

export const dynamicParams = false

export function generateStaticParams() {
  return getCatalog().flatMap((entry) =>
    entry.brands.flatMap((brand) =>
      brand.models
        .filter((model) => model.hasPage)
        .map((model) => ({ job: entry.job.slug, brand: brand.slug, model: model.slug }))
    )
  )
}

const carOf = (model: CatalogModelEntry) => `${model.brandName} ${model.name}`
const pathOf = (entry: CatalogJobEntry, model: CatalogModelEntry) =>
  `/kostos/${entry.job.slug}/${model.brandSlug}/${model.slug}/`
const titleOf = (entry: CatalogJobEntry, model: CatalogModelEntry) =>
  `${entry.job.name} ${carOf(model)}: από ${model.from}€ ${PLUS_VAT}`
const jobWithAlias = (entry: CatalogJobEntry) =>
  entry.job.alias ? `${entry.job.phrase} (${entry.job.alias})` : entry.job.phrase

export async function generateMetadata({ params }: PageProps) {
  const { job, brand, model: modelSlug } = await params
  const found = getCatalogModel(job, brand, modelSlug)
  if (!found) return {}
  const { entry, model } = found
  const years = modelYears(model)
  return priceMetadata({
    title: titleOf(entry, model),
    description: fitDescription(
      `${quotesLabel(model.quotes.length)} συνεργείων για ${jobWithAlias(entry)} σε ${carOf(model)}${years ? ` του ${years}` : ''}, από ${model.from}€ ${PLUS_VAT}.`,
      [],
      'Πραγματικές τιμές ανά έτος και κινητήρα.'
    ),
    path: pathOf(entry, model),
  })
}

function buildFaqs(entry: CatalogJobEntry, model: CatalogModelEntry): PriceFaqItem[] {
  const car = carOf(model)
  const lowest = model.quotes.find((quote) => quote.price === model.from)
  // The car the lowest quote was for, as far as the sheet recorded it.
  const lowestCar = lowest ? [lowest.year ? `μοντέλο ${lowest.year}` : '', engineLabel(lowest)].filter(Boolean).join(', ') : ''
  return [
    {
      question: `Πόσο κοστίζει η ${entry.job.phrase} σε ${car};`,
      answer:
        `Στις ${quotesLabel(model.quotes.length)} που έδωσαν συνεργεία μέσω NextService για ${car} την περίοδο ${QUOTES_PERIOD}, η χαμηλότερη ήταν ${model.from}€ ${PLUS_VAT}${lowestCar ? ` (${lowestCar})` : ''}` +
        `${model.to > model.from ? ` και η υψηλότερη ${model.to}€ ${PLUS_VAT}` : ''}. Κάθε προσφορά, με το έτος και τον κινητήρα του αυτοκινήτου, είναι στον πίνακα της σελίδας.`,
    },
    {
      question: `Ισχύουν αυτές οι τιμές για το δικό μου ${model.name};`,
      answer: `Είναι τιμές που δόθηκαν σε άλλους πελάτες, για το δικό τους ${car}, και δείχνουν πού κινείται το κόστος. Το έτος, ο κινητήρας και τα ανταλλακτικά που προτείνει το συνεργείο αλλάζουν την τιμή. Για το δικό σου ισχύει μόνο η προσφορά που θα πάρεις στο αίτημά σου.`,
    },
    VAT_FAQ,
    OWN_CAR_FAQ,
  ]
}

export default async function ModelPricesPage({ params }: PageProps) {
  const { job: jobSlug, brand: brandSlug, model: modelSlug } = await params
  const found = getCatalogModel(jobSlug, brandSlug, modelSlug)
  if (!found) notFound()

  const { entry, brand, model } = found
  const { job } = entry
  const car = carOf(model)
  const years = modelYears(model)
  const path = pathOf(entry, model)
  const jobPath = `/kostos/${job.slug}/`
  const brandPath = `${jobPath}${brand.slug}/`
  const crumbs = [
    HOME_CRUMB,
    PRICES_CRUMB,
    { name: job.name, path: jobPath },
    // A model with a page has enough quotes for its brand to have one too.
    { name: brand.name, path: brandPath },
    { name: model.name, path },
  ]
  const faqs = buildFaqs(entry, model)
  const siblings = brand.models.filter((other) => other.hasPage && other.slug !== model.slug)
  const elsewhere = sameModelElsewhere(job.slug, brand.slug, model.slug)

  return (
    <>
      <script
        {...jsonLdScript(
          graphJsonLd([pricePageJsonLd({ name: titleOf(entry, model), path }), crumbsJsonLd(crumbs), faqJsonLd(faqs)])
        )}
      />

      <div className="min-h-screen bg-surface pb-16">
        <div className="mx-auto max-w-4xl px-5 pt-8 md:px-8">
          <PriceCrumbs crumbs={crumbs} />

          <header className="mb-8">
            <h1 className="text-3xl font-black tracking-tight text-on-surface sm:text-5xl">
              {job.name} <span className="text-primary">{car}</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-secondary">
              {quotesLabel(model.quotes.length)} συνεργείων για {jobWithAlias(entry)} σε {car}, από{' '}
              <strong className="text-on-surface">{model.from}€ {PLUS_VAT}</strong>.
              {years && ` Δόθηκαν για αυτοκίνητα του ${years}.`}
            </p>
            <div className="mt-6">
              <PriceCta
                label={`Ζήτα προσφορά για το δικό σου ${model.name}`}
                category={job.category}
                brand={formBrand(brand)}
                model={model.name}
              />
            </div>
          </header>

          <section>
            <h2 className="mb-4 text-2xl font-bold tracking-tight text-on-surface">
              Οι προσφορές, ανά έτος και κινητήρα
            </h2>
            <QuoteTable
              quotes={model.quotes}
              caption={`${job.name} ${car}${years ? ` (${years})` : ''}: προσφορές συνεργείων`}
            />
          </section>

          <div className="mt-6">
            <PriceNote />
          </div>

          <section className="mt-12">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">Τι αλλάζει την τιμή</h2>
            <p className="text-base leading-relaxed text-secondary">{job.what}</p>
            <p className="mt-3 text-base leading-relaxed text-secondary">{job.priceFactors}</p>
            <p className="mt-3 text-base leading-relaxed text-secondary">
              Οι τιμές για κάθε άλλο μοντέλο είναι στη σελίδα{' '}
              <Link href={jobPath} className="font-bold text-primary underline-offset-2 hover:underline">
                {job.name}: κόστος ανά μοντέλο
              </Link>
              .
            </p>
            <div className="mt-6">
              <PriceCta
                label={`Ζήτα προσφορά για το δικό σου ${model.name}`}
                category={job.category}
                brand={formBrand(brand)}
                model={model.name}
              />
            </div>
          </section>

          <PriceFaq faqs={faqs} />

          <PriceLinks
            title={`Άλλες εργασίες σε ${car}`}
            links={elsewhere.map((other) => ({
              label: `${other.job.name} ${car}`,
              href: `/kostos/${other.job.slug}/${brand.slug}/${other.model.slug}/`,
            }))}
          />

          <PriceLinks
            title={`${job.name} σε άλλα ${brand.name}`}
            links={siblings.map((other) => ({
              label: `${brand.name} ${other.name}`,
              href: `${jobPath}${brand.slug}/${other.slug}/`,
            }))}
          />
        </div>
      </div>
    </>
  )
}
