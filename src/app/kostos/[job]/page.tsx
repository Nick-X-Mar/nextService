import Link from 'next/link'
import { notFound } from 'next/navigation'
import Icon from '@/components/ui/Icon'
import { graphJsonLd, jsonLdScript, faqJsonLd } from '@/lib/seo'
import {
  QUOTES_PERIOD,
  getCatalog,
  getCatalogJob,
  modelsLabel,
  modelsWithPages,
  quotesLabel,
  type CatalogJobEntry,
} from '@/lib/price-catalog'
import { PLUS_VAT } from '@/utils/vat'
import {
  ModelCard,
  ModelTable,
  OWN_CAR_FAQ,
  PriceCrumbs,
  PriceCta,
  PriceFaq,
  PriceLinks,
  PriceNote,
  VAT_FAQ,
  type PriceFaqItem,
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

/** How many of the most-quoted models the page leads with. */
const TOP_MODELS = 8

/** How many brands, most quotes first, start with their models showing. */
const OPEN_BRANDS = 3

const pathOf = (entry: CatalogJobEntry) => `/kostos/${entry.job.slug}/`
const titleOf = (entry: CatalogJobEntry) => `${entry.job.name}: κόστος από ${entry.from}€ ${PLUS_VAT}`
const jobWithAlias = (entry: CatalogJobEntry) =>
  entry.job.alias ? `${entry.job.phrase} (${entry.job.alias})` : entry.job.phrase

export async function generateMetadata({ params }: PageProps) {
  const entry = getCatalogJob((await params).job)
  if (!entry) return {}
  return priceMetadata({
    title: titleOf(entry),
    description: fitDescription(
      `${quotesLabel(entry.quoteCount)} συνεργείων για ${jobWithAlias(entry)} σε ${modelsLabel(entry.modelCount)}, από ${entry.from}€ ${PLUS_VAT}.`,
      [],
      'Πραγματικές τιμές ανά μάρκα, μοντέλο, έτος και κινητήρα.'
    ),
    path: pathOf(entry),
  })
}

function buildFaqs(entry: CatalogJobEntry): PriceFaqItem[] {
  const examples = modelsWithPages(entry)
    .slice(0, 5)
    .map((model) => `${model.brandName} ${model.name} από ${model.from}€`)
  return [
    {
      question: `Πόσο κοστίζει η ${entry.job.phrase};`,
      answer:
        `Εξαρτάται από το αυτοκίνητο. Στις ${quotesLabel(entry.quoteCount)} που έδωσαν συνεργεία μέσω NextService την περίοδο ${QUOTES_PERIOD}, η χαμηλότερη ήταν ${entry.from}€ ${PLUS_VAT}.` +
        (examples.length ? ` Στα μοντέλα με τις περισσότερες προσφορές: ${examples.join(', ')}, όλα χωρίς ΦΠΑ.` : ''),
    },
    {
      question: 'Γιατί αλλάζει η τιμή από αυτοκίνητο σε αυτοκίνητο;',
      answer: `${entry.job.what} ${entry.job.priceFactors}`,
    },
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
  const top = modelsWithPages(entry).slice(0, TOP_MODELS)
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
              {quotesLabel(entry.quoteCount)} συνεργείων για {jobWithAlias(entry)} σε{' '}
              {modelsLabel(entry.modelCount)}, από <strong className="text-on-surface">{entry.from}€ {PLUS_VAT}</strong>.
              Είναι οι τιμές που έδωσαν συνεργεία σε πελάτες του NextService για το δικό τους
              αυτοκίνητο.
            </p>
            <div className="mt-6">
              <PriceCta label="Ζήτα προσφορά για το αυτοκίνητό σου" category={job.category} />
            </div>
          </header>

          <PriceNote />

          {top.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-4 text-2xl font-bold tracking-tight text-on-surface">
                Τα μοντέλα με τις περισσότερες προσφορές
              </h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {top.map((model) => (
                  <li key={`${model.brandSlug}/${model.slug}`}>
                    <ModelCard model={model} jobSlug={job.slug} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-12">
            <h2 className="text-2xl font-bold tracking-tight text-on-surface">Τιμές ανά μάρκα και μοντέλο</h2>
            <p className="mb-4 mt-2 text-sm text-on-surface-variant">
              Δίπλα σε κάθε μοντέλο, τα έτη των αυτοκινήτων για τα οποία δόθηκαν οι προσφορές. Όπου
              το μοντέλο είναι σύνδεσμος, η σελίδα του έχει κάθε προσφορά με έτος και κινητήρα.
            </p>

            {/* Every brand is in the HTML; all but the first few start closed,
                or the page runs to nineteen screens on a phone. */}
            <div className="space-y-3">
              {entry.brands.map((brand, i) => (
                <details
                  key={brand.slug}
                  id={brand.slug}
                  open={i < OPEN_BRANDS}
                  className="group scroll-mt-20 overflow-hidden rounded-xl border border-outline-variant/10 bg-surface-container-lowest shadow-[0_4px_24px_rgba(27,28,28,0.04)]"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
                    <span>
                      <h3 className="text-base font-bold text-on-surface">{brand.name}</h3>
                      <span className="mt-0.5 block text-xs text-on-surface-variant">
                        {quotesLabel(brand.quoteCount)} · από {brand.from}€ {PLUS_VAT}
                      </span>
                    </span>
                    <Icon
                      name="expand_more"
                      size="md"
                      className="shrink-0 text-on-surface-variant transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <div className="border-t border-outline-variant/20">
                    <ModelTable
                      bare
                      models={brand.models}
                      jobSlug={job.slug}
                      caption={`${job.name} ${brand.name}: προσφορές ανά μοντέλο`}
                    />
                    {brand.hasPage && (
                      <p className="border-t border-outline-variant/10 px-4 py-3 text-sm">
                        <Link
                          href={`${path}${brand.slug}/`}
                          className="font-bold text-primary underline-offset-2 hover:underline"
                        >
                          {job.name} {brand.name}: όλες οι προσφορές
                        </Link>
                      </p>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </section>

          <section className="mt-12">
            <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">Τι αλλάζει την τιμή</h2>
            <p className="text-base leading-relaxed text-secondary">{job.what}</p>
            <p className="mt-3 text-base leading-relaxed text-secondary">{job.priceFactors}</p>
            <div className="mt-6">
              <PriceCta label="Ζήτα προσφορά για το αυτοκίνητό σου" category={job.category} />
            </div>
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
