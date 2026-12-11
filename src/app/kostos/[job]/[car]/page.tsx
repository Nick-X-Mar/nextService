import Link from 'next/link'
import { notFound } from 'next/navigation'
import { graphJsonLd, jsonLdScript, faqJsonLd } from '@/lib/seo'
import {
  QUOTES_PERIOD,
  formBrand,
  getCatalog,
  getCatalogModel,
  modelYears,
  modelsOf,
  quotesLabel,
  sameModelElsewhere,
  type CatalogFaq,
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
  TypicalPrice,
  VAT_FAQ,
} from '../../components/PriceParts'
import { HOME_CRUMB, PRICES_CRUMB, crumbsJsonLd, fitDescription, priceMetadata, pricePageJsonLd } from '../../price-seo'

interface PageProps {
  params: Promise<{ job: string; car: string }>
}

export const dynamicParams = false

export function generateStaticParams() {
  return getCatalog().flatMap((entry) => modelsOf(entry).map((model) => ({ job: entry.job.slug, car: model.slug })))
}

const carOf = (model: CatalogModelEntry) => `${model.brandName} ${model.name}`
const pathOf = (entry: CatalogJobEntry, model: CatalogModelEntry) => `/kostos/${entry.job.slug}/${model.slug}/`
const titleOf = (entry: CatalogJobEntry, model: CatalogModelEntry) =>
  `${entry.job.name} ${carOf(model)}: συνήθως από ${model.from}€ ${PLUS_VAT}`
/** "Toyota Yaris του 1999–2014": the cars the quotes were for. */
const carWithYears = (model: CatalogModelEntry) =>
  `${carOf(model)}${modelYears(model) ? ` του ${modelYears(model)}` : ''}`

export async function generateMetadata({ params }: PageProps) {
  const { job, car } = await params
  const found = getCatalogModel(job, car)
  if (!found) return {}
  const { entry, model } = found
  return priceMetadata({
    title: titleOf(entry, model),
    description: fitDescription(
      `Η ${entry.job.phrase} σε ${carOf(model)} κοστίζει συνήθως από ${model.from}€ ${PLUS_VAT}, από ${quotesLabel(model.quoteCount)} συνεργείων.`,
      [],
      'Ζήτα προσφορά για το δικό σου.'
    ),
    path: pathOf(entry, model),
  })
}

function buildFaqs(entry: CatalogJobEntry, model: CatalogModelEntry): CatalogFaq[] {
  const car = carOf(model)
  return [
    {
      question: `Πόσο κοστίζει η ${entry.job.phrase} σε ${car};`,
      answer: `Συνήθως από ${model.from}€ ${PLUS_VAT}: τόσο ή περισσότερο ήταν τουλάχιστον τρεις στις τέσσερις από τις ${quotesLabel(model.quoteCount)} που έδωσαν συνεργεία μέσω NextService για ${carWithYears(model)}, την περίοδο ${QUOTES_PERIOD}. Για το δικό σου ισχύει η προσφορά που θα πάρεις στο αίτημά σου.`,
    },
    {
      question: `Ισχύει αυτό το ποσό για το δικό μου ${model.name};`,
      answer: `Δείχνει πού κινείται συνήθως το κόστος, από προσφορές που δόθηκαν σε άλλους πελάτες για το δικό τους ${car}. Το έτος, ο κινητήρας και τα ανταλλακτικά που προτείνει το συνεργείο αλλάζουν την τιμή. Για το δικό σου ισχύει μόνο η προσφορά που θα πάρεις στο αίτημά σου.`,
    },
    VAT_FAQ,
    OWN_CAR_FAQ,
  ]
}

export default async function ModelPricePage({ params }: PageProps) {
  const { job: jobSlug, car: carSlug } = await params
  const found = getCatalogModel(jobSlug, carSlug)
  if (!found) notFound()

  const { entry, brand, model } = found
  const { job } = entry
  const car = carOf(model)
  const path = pathOf(entry, model)
  const jobPath = `/kostos/${job.slug}/`
  const crumbs = [HOME_CRUMB, PRICES_CRUMB, { name: job.name, path: jobPath }, { name: car, path }]
  const faqs = buildFaqs(entry, model)
  const siblings = brand.models.filter((other) => other.slug !== model.slug)
  const elsewhere = sameModelElsewhere(job.slug, model.slug)
  const cta = (
    <PriceCta
      label={`Ζήτα προσφορά για το δικό σου ${model.name}`}
      category={job.category}
      brand={formBrand(brand.key, brand.name)}
      model={model.name}
    />
  )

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
          </header>

          <TypicalPrice from={model.from} quoteCount={model.quoteCount} of={carWithYears(model)} />

          <div className="mt-6">{cta}</div>

          <div className="mt-8">
            <PriceNote />
          </div>

          <section className="mt-12">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">Σε σύγκριση με άλλα αυτοκίνητα</h2>
            <p className="text-base leading-relaxed text-secondary">
              Για όλα τα {brand.name} μαζί, οι προσφορές για {job.phrase} ξεκινούν συνήθως από{' '}
              <strong className="text-on-surface">{brand.from}€ {PLUS_VAT}</strong>, και για όλα τα
              αυτοκίνητα από <strong className="text-on-surface">{entry.from}€ {PLUS_VAT}</strong>.
            </p>
          </section>

          <section className="mt-12">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">Τι αλλάζει την τιμή</h2>
            <p className="text-base leading-relaxed text-secondary">{job.priceFactors}</p>
            <p className="mt-3 text-base leading-relaxed text-secondary">
              Τι περιλαμβάνει η δουλειά και πότε χρειάζεται, στη σελίδα{' '}
              <Link href={jobPath} className="font-bold text-primary underline-offset-2 hover:underline">
                {job.name}: κόστος και τι να ξέρεις
              </Link>
              .
            </p>
            <div className="mt-6">{cta}</div>
          </section>

          <PriceFaq faqs={faqs} />

          <PriceLinks
            title={`Άλλες εργασίες σε ${car}`}
            links={elsewhere.map((other) => ({
              label: `${other.job.name} ${car}`,
              href: `/kostos/${other.job.slug}/${other.model.slug}/`,
            }))}
          />

          <PriceLinks
            title={`${job.name} σε άλλα ${brand.name}`}
            links={siblings.map((other) => ({
              label: `${brand.name} ${other.name}`,
              href: `${jobPath}${other.slug}/`,
            }))}
          />
        </div>
      </div>
    </>
  )
}
