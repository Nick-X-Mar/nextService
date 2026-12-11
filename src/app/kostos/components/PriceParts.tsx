import Link from 'next/link'
import Icon from '@/components/ui/Icon'
import PlusVat from '@/components/PlusVat'
import {
  QUOTES_PERIOD,
  quotesLabel,
  type CatalogBrandEntry,
  type CatalogFaq,
  type GuideSection,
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

/** The page's one figure: what the job usually costs from, and what that is drawn from. */
export function TypicalPrice({ from, quoteCount, of }: {
  from: number
  quoteCount: number
  /** What the quotes were for, after "για": "Toyota Yaris του 1999–2014". */
  of?: string
}) {
  return (
    <div className={`${CARD} p-6`}>
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-on-surface-variant">Συνήθως από</p>
      <p className="mt-1 text-5xl font-black tracking-tight text-primary" data-testid="typical-price">
        {from}€<PlusVat className="text-on-surface-variant" />
      </p>
      <p className="mt-3 text-sm leading-relaxed text-secondary">
        Από {quotesLabel(quoteCount)} συνεργείων{of ? ` για ${of}` : ''}, την περίοδο {QUOTES_PERIOD}.
      </p>
    </div>
  )
}

/** What the figure is, said once on every page that shows one. */
export function PriceNote() {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-4">
      <Icon name="info" size="md" className="shrink-0 text-primary" />
      <p className="text-sm leading-relaxed text-on-surface">
        <strong>Πώς βγαίνει το ποσό.</strong> Το «συνήθως από» βγαίνει από τις προσφορές που έδωσαν
        συνεργεία σε πελάτες του NextService, χωρίς ΦΠΑ: τουλάχιστον τρεις στις τέσσερις ήταν αυτό το
        ποσό ή περισσότερο. Δεν είναι τιμοκατάλογος: για το δικό σου αυτοκίνητο ισχύει μόνο η
        προσφορά που θα πάρεις στο αίτημά σου, όπου το συνεργείο γράφει και τι περιλαμβάνει.
      </p>
    </div>
  )
}

/** The job's figure per brand, and under each brand its models that have one. */
export function BrandTable({ brands, jobSlug, caption }: {
  brands: CatalogBrandEntry[]
  jobSlug: string
  caption: string
}) {
  return (
    <div className={`${CARD} overflow-hidden`}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-outline-variant/20 bg-surface-container-low">
          <tr>
            <th scope="col" className={TH}>Αυτοκίνητο</th>
            <th scope="col" className={`${TH} text-right`}>Συνήθως από</th>
          </tr>
        </thead>
        {brands.map((brand) => (
          <tbody key={brand.slug} className="border-t border-outline-variant/20 first:border-t-0">
            <tr>
              <th scope="row" className="px-4 pb-1 pt-3 text-left text-base font-bold text-on-surface">
                {brand.name}
              </th>
              <td className="whitespace-nowrap px-4 pb-1 pt-3 text-right text-base font-bold text-on-surface">
                {brand.from}€<PlusVat className="text-on-surface-variant" />
              </td>
            </tr>
            {brand.models.map((model) => (
              <tr key={model.slug}>
                <th scope="row" className="px-4 py-2 pl-8 text-left font-medium">
                  <Link
                    href={`/kostos/${jobSlug}/${model.slug}/`}
                    className="font-bold text-primary underline-offset-2 hover:underline"
                  >
                    {model.brandName} {model.name}
                  </Link>
                </th>
                <td className="whitespace-nowrap px-4 py-2 text-right text-secondary">
                  {model.from}€<PlusVat className="text-on-surface-variant" />
                </td>
              </tr>
            ))}
            <tr aria-hidden="true">
              <td colSpan={2} className="h-2" />
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  )
}

/** The job's guide: what people ask about it before they ask what it costs. */
export function Guide({ sections }: { sections: GuideSection[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.title} className="mt-12">
          <h2 className="mb-3 text-2xl font-bold tracking-tight text-on-surface">{section.title}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="mt-3 text-base leading-relaxed text-secondary first:mt-0">
              {paragraph}
            </p>
          ))}
          {section.points && (
            <ul className="mt-4 space-y-2">
              {section.points.map((point) => (
                <li key={point} className="flex items-start gap-2.5 text-base leading-relaxed text-secondary">
                  <Icon name="check_circle" size="sm" className="mt-1 shrink-0 text-primary" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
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
export const VAT_FAQ: CatalogFaq = {
  question: 'Περιλαμβάνεται ο ΦΠΑ;',
  answer: 'Όχι. Τα συνεργεία δίνουν τις προσφορές τους χωρίς ΦΠΑ, γι’ αυτό κάθε ποσό εδώ γράφεται «+ ΦΠΑ».',
}

export const OWN_CAR_FAQ: CatalogFaq = {
  question: 'Πώς παίρνω τιμή για το δικό μου αυτοκίνητο;',
  answer:
    'Στέλνεις αίτημα με τα στοιχεία του αυτοκινήτου και τη δουλειά που χρειάζεσαι. Είναι δωρεάν και χωρίς δέσμευση: σου απαντούν με προσφορά όσα συνεργεία μπορούν να σε εξυπηρετήσουν, και διαλέγεις εσύ. Το NextService εξυπηρετεί την Αττική.',
}

/** Rendered on the page: the FAQPage node of the page describes exactly this. */
export function PriceFaq({ faqs }: { faqs: CatalogFaq[] }) {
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
