'use client'

import Icon from '@/components/ui/Icon'
import type { PriceEstimate } from '@/hooks/usePriceEstimate'
import PlusVat from '@/components/PlusVat'

interface EstimatedCostCardProps {
  estimate: PriceEstimate | null
}

/**
 * Reads the estimate back to the customer as a floor, never a range: the number is the
 * lowest we have quoted for this exact car, so "από X€" is the only claim it supports.
 * Naming the cars it came from is the whole point — a bare number invites "από πού το
 * βγάλατε;".
 *
 * Without a match there is no card at all, and none while the lookup runs. A card that
 * said «Δεν υπάρχουν επαρκή στοιχεία» met most visitors right after a page that showed
 * them a price (a hot deal, /kostos/), and they left; one that spun and then vanished
 * promised a price four times in five.
 */
/** The customer types the car in lowercase as often as not ("fiesta", "toyota"). */
const titleCase = (s: string) =>
  s.replace(/\S+/g, (w) => (w.length > 3 && w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w))

function basisText(estimate: PriceEstimate): string {
  const { basedOnPastJobs, brand, model, yearFrom, yearTo } = estimate
  const period = yearFrom === yearTo ? `${yearFrom}` : `${yearFrom}-${yearTo}`
  const car = titleCase(`${brand} ${model || ''} ${period}`.replace(/\s+/g, ' ').trim())

  return basedOnPastJobs === 1
    ? `Με βάση ${car} που έχουμε εξυπηρετήσει`
    : `Με βάση ${basedOnPastJobs} αντίστοιχα ${car} που έχουμε εξυπηρετήσει`
}

export default function EstimatedCostCard({ estimate }: EstimatedCostCardProps) {
  if (!estimate) return null

  const basis = basisText(estimate)

  return (
    <div className="mt-3 bg-primary/5 rounded-2xl border border-primary/10 p-4">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <Icon name="payments" className="text-primary" size="md" />
        </div>
        <div className="flex-1">
          <p className="text-[0.7rem] font-black uppercase tracking-widest text-on-surface-variant/80">
            Εκτιμωμενο Κοστος Απο
          </p>
          <p className="text-xl font-black text-primary">{estimate.estimatedCost}€<PlusVat /></p>
        </div>
      </div>
      <p className="text-xs font-semibold text-on-surface-variant/80 mt-3 ml-[52px]">{basis}</p>
      <p className="text-xs font-semibold text-tertiary mt-2 ml-[52px]">
        Ενδεικτική εκτίμηση — συμπλήρωσε τα στοιχεία σου για να λάβεις πραγματικές προσφορές από συνεργεία
      </p>
    </div>
  )
}
