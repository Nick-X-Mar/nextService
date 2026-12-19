/**
 * About how long a garage will keep the car, as it says on its offer
 * (`Offers.repairDuration`): it is what clients asked in the chat before they
 * could decide. Offers from before it was asked, and some the admin files for
 * a garage, have none.
 */
export type RepairUnit = 'hours' | 'days'

export interface RepairDuration {
  amount: number
  unit: RepairUnit
}

export const MAX_REPAIR_DURATION: Record<RepairUnit, number> = { hours: 48, days: 90 }

/** The duration in `raw`, null when it has none, undefined when it is not one. */
export function parseRepairDuration(raw: unknown): RepairDuration | null | undefined {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'object') return undefined
  const { amount, unit } = raw as { amount?: unknown; unit?: unknown }
  if (unit !== 'hours' && unit !== 'days') return undefined
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > MAX_REPAIR_DURATION[unit]) return undefined
  return { amount, unit }
}

/** «περίπου 4 ημέρες», or '' without one. */
export function repairDurationLabel(duration: RepairDuration | null | undefined): string {
  if (!duration) return ''
  const { amount, unit } = duration
  const word = unit === 'hours' ? (amount === 1 ? 'ώρα' : 'ώρες') : amount === 1 ? 'ημέρα' : 'ημέρες'
  return `περίπου ${amount} ${word}`
}
