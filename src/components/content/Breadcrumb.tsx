import Link from 'next/link'

export interface BreadcrumbStep {
  name: string
  href: string
}

/**
 * The uppercase micro-label breadcrumb used across the marketing pages: Αρχική,
 * then `trail`, then the page itself (`label`).
 *
 * The links are 15px of text, so each one's tap area reaches 14px above and
 * below it (`before:`), 44px in all, without moving the line.
 */
export default function Breadcrumb({ label, trail = [] }: { label: string; trail?: BreadcrumbStep[] }) {
  const steps: BreadcrumbStep[] = [{ name: 'Αρχική', href: '/' }, ...trail]
  return (
    <nav aria-label="Διαδρομή πλοήγησης" className="mb-6">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-[10px] font-bold uppercase tracking-[0.1em] text-on-surface-variant">
        {steps.map((step) => (
          <li key={step.href} className="flex items-center gap-1.5">
            <Link
              href={step.href}
              className="relative transition-colors hover:text-primary before:absolute before:-inset-x-1 before:-inset-y-3.5 before:content-['']"
            >
              {step.name}
            </Link>
            <span aria-hidden="true">/</span>
          </li>
        ))}
        <li className="text-primary" aria-current="page">{label}</li>
      </ol>
    </nav>
  )
}
