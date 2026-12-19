/**
 * What BulkGate's credits are worth, and when the admin hears they are running
 * out. One credit is one SMS part to a Greek mobile from a text sender, and
 * 20€ buy 500 of them (the top-up page, 2026-12-19; no ΦΠΑ, by reverse
 * charge). The 0.033€ on BulkGate's site is the price with its largest bonus,
 * 21% for 1,000€ and more; a top-up of 20€ gets 3%, left out here.
 */
export const CREDIT_EUR = 0.04

/** Below these, in euro, the balance is `low` and then `critical`. */
export const SMS_CREDIT_LOW_EUR = 5
export const SMS_CREDIT_CRITICAL_EUR = 1

export type SmsCreditLevel = 'ok' | 'low' | 'critical' | 'empty'

export interface SmsCredit {
  /** BulkGate's own unit. */
  credit: number
  eur: number
  /** One-part SMS the balance still covers. */
  smsLeft: number
  level: SmsCreditLevel
  checkedAt: string
}

const SEVERITY: Record<SmsCreditLevel, number> = { ok: 0, low: 1, critical: 2, empty: 3 }

/** `empty` is less than one SMS, not zero: 0.4 credits send nothing either. */
export function smsCreditLevel(credit: number): SmsCreditLevel {
  if (credit < 1) return 'empty'
  const eur = credit * CREDIT_EUR
  if (eur < SMS_CREDIT_CRITICAL_EUR) return 'critical'
  if (eur < SMS_CREDIT_LOW_EUR) return 'low'
  return 'ok'
}

export const isWorseLevel = (level: SmsCreditLevel, than: SmsCreditLevel): boolean =>
  SEVERITY[level] > SEVERITY[than]
