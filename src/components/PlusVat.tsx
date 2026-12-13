import { PLUS_VAT } from '@/utils/vat'

/**
 * The "+ ΦΠΑ" note after a garage's price. Sized relative to the price it
 * follows (em), so it reads as a suffix whatever the price's size, and inherits
 * its color unless told otherwise. Never below 10px: after a 14px price it came
 * out at 7.7px, and the VAT is part of the price.
 */
export default function PlusVat({ className = '' }: { className?: string }) {
  return <span className={`ml-1 text-[max(0.55em,10px)] font-bold whitespace-nowrap ${className}`}>{PLUS_VAT}</span>
}
