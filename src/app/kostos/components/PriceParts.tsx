import Link from 'next/link'
import Icon from '@/components/ui/Icon'
import PlusVat from '@/components/PlusVat'
import {
  QUOTES_PERIOD,
  engineLabel,
  modelYears,
  quotesLabel,
  type CatalogModelEntry,
  type CatalogQuote,
} from '@/lib/price-catalog'
import type { PriceCrumb } from '../price-seo'
import RequestQuoteButton from './RequestQuoteButton'

/** The pieces the price pages (/kostos/) share. All of it is server-rendered. */

const CARD = 'rounded-xl border border-outline-variant/10 bg-surface-container-lowest shadow-[0_4px_24px_rgba(27,28,28,0.04)]'
const TH = 'px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.1em] text-on-surface-variant'

/** The visible breadcrumb: the same steps as the page's BreadcrumbList. */
export function PriceCrumbs({ crumbs }: { crumbs: PriceCrumb[] }) {
  return (
    <nav aria-label="Διαδρομή πλοήγησης" className="mb-6">
      <ol className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-on-surface-variant">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1
          return (
            <li key={crumb.path} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true">/</span>}
              {last ? (
                <span className="text-primary">{crumb.name}</span>
              ) : (
                <Link href={crumb.path} className="transition-colors hover:text-primary">
                  {crumb.name}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** What a price on these pages is, said once on every page that shows one. */
export function PriceNote() {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-4">
      <Icon name="info" size="md" className="shrink-0 text-primary" />
      <p className="text-sm leading-relaxed text-on-surface">
        <strong>Πώς διαβάζονται οι τιμές.</strong> Κάθε τιμή είναι η χαμηλότερη προσφορά που πήρε
        ένας πελάτης του NextService από τα συνεργεία για το δικό του αυτοκίνητο, την περίοδο{' '}
        {QUOTES_PERIOD}, χωρίς ΦΠΑ. Δεν είναι τιμοκατάλογος: για το δικό σου αυτοκίνητο ισχύει μόνο η
        προσφορά που θα πάρεις στο αίτημά σου, όπου το συνεργείο γράφει και τι περιλαμβάνει.
      </p>
    </div>
  )
}

/** One model's quotes, one row each. */
export function QuoteTable({ quotes, caption }: { quotes: CatalogQuote[]; caption: string }) {
  return (
    <div className={`${CARD} overflow-hidden`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-outline-variant/20 bg-surface-container-low">
          <tr>
            <th scope="col" className={TH}>Έτος</th>
            <th scope="col" className={TH}>Κινητήρας</th>
            <th scope="col" className={`${TH} text-right`}>Προσφορά</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant/10">
          {quotes.map((quote, i) => (
            <tr key={i}>
              <td className="px-4 py-3 font-medium text-on-surface">{quote.year ?? '—'}</td>
              <td className="px-4 py-3 text-secondary">{engineLabel(quote) || '—'}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right text-base font-bold text-on-surface">
                {quote.price}€<PlusVat className="text-on-surface-variant" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Models with how many quotes each has and its lowest: a link where the model has a page. */
export function ModelTable({ models, jobSlug, caption, bare = false }: {
  models: CatalogModelEntry[]
  jobSlug: string
  caption: string
  /** Without the card around it, for a table that already sits inside one. */
  bare?: boolean
}) {
  return (
    <div className={bare ? '' : `${CARD} overflow-hidden`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-outline-variant/20 bg-surface-container-low">
          <tr>
            <th scope="col" className={TH}>Μοντέλο</th>
            <th scope="col" className={`${TH} text-right`}>Προσφορές</th>
            <th scope="col" className={`${TH} text-right`}>Από</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant/10">
          {models.map((model) => {
            const years = modelYears(model)
            return (
              <tr key={`${model.brandSlug}/${model.slug}`}>
                <th scope="row" className="px-4 py-3 text-left font-medium text-on-surface">
                  {model.hasPage ? (
                    <Link
                      href={`/kostos/${jobSlug}/${model.brandSlug}/${model.slug}/`}
                      className="font-bold text-primary underline-offset-2 hover:underline"
                    >
                      {model.name}
                    </Link>
                  ) : (
                    model.name
                  )}
                  {years && (
                    <span className="block whitespace-nowrap text-xs font-normal text-on-surface-variant sm:ml-2 sm:inline">
                      {years}
                    </span>
                  )}
                </th>
                <td className="px-4 py-3 text-right text-secondary">{model.quotes.length}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right text-base font-bold text-on-surface">
                  {model.from}€<PlusVat className="text-on-surface-variant" />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** A model as a card: the hub's most-quoted models. */
export function ModelCard({ model, jobSlug }: { model: CatalogModelEntry; jobSlug: string }) {
  return (
    <Link
      href={`/kostos/${jobSlug}/${model.brandSlug}/${model.slug}/`}
      className={`${CARD} block h-full p-5 transition-all duration-300 hover:shadow-2xl hover:shadow-on-surface/5`}
    >
      <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-on-surface-variant">
        {quotesLabel(model.quotes.length)}
      </span>
      <span className="mt-1 block text-lg font-bold text-on-surface">
        {model.brandName} {model.name}
      </span>
      <span className="mt-2 block text-sm text-secondary">
        από <strong className="text-xl font-black text-primary">{model.from}€</strong>
        <PlusVat className="text-on-surface-variant" />
      </span>
    </Link>
  )
}

/** The way from a price to a request: the button, and what sending one costs. */
export function PriceCta({ label, category, brand, model }: {
  label: string
  category?: string
  brand?: string
  model?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <RequestQuoteButton label={label} category={category} brand={brand} model={model} />
      <span className="text-sm text-on-surface-variant">Δωρεάν και χωρίς δέσμευση.</span>
    </div>
  )
}

/** The answers that are the same on every price page. */
export const VAT_FAQ: PriceFaqItem = {
  question: 'Περιλαμβάνεται ο ΦΠΑ στις τιμές;',
  answer:
    'Όχι. Τα συνεργεία δίνουν τις προσφορές τους χωρίς ΦΠΑ, γι’ αυτό κάθε τιμή εδώ γράφεται «+ ΦΠΑ».',
}

export const OWN_CAR_FAQ: PriceFaqItem = {
  question: 'Πώς παίρνω τιμή για το δικό μου αυτοκίνητο;',
  answer:
    'Στέλνεις αίτημα με τη μάρκα, το μοντέλο, το έτος και τον κινητήρα. Είναι δωρεάν και χωρίς δέσμευση: σου απαντούν με προσφορά όσα συνεργεία μπορούν να σε εξυπηρετήσουν, και διαλέγεις εσύ. Το NextService εξυπηρετεί την Αττική.',
}

export interface PriceFaqItem {
  question: string
  answer: string
}

/** Rendered on the page: the FAQPage node of the page describes exactly this. */
export function PriceFaq({ faqs }: { faqs: PriceFaqItem[] }) {
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-2xl font-bold tracking-tight text-on-surface">Συχνές ερωτήσεις</h2>
      <div className="space-y-3">
        {faqs.map((faq) => (
          <details key={faq.question} className={`${CARD} group overflow-hidden`}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
              <h3 className="text-sm font-bold text-on-surface md:text-base">{faq.question}</h3>
              <Icon
                name="expand_more"
                size="md"
                className="shrink-0 text-on-surface-variant transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="px-5 pb-5 text-sm leading-relaxed text-secondary">{faq.answer}</div>
          </details>
        ))}
      </div>
    </section>
  )
}

/** A row of links to other price pages. */
export function PriceLinks({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  if (links.length === 0) return null
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-2xl font-bold tracking-tight text-on-surface">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="inline-flex items-center rounded-full border border-outline-variant/30 bg-surface-container-lowest px-4 py-2 text-sm font-bold text-on-surface transition-colors duration-200 hover:bg-surface-container"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
