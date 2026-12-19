'use client'

import { styles } from '@/styles/styles'
import { MAX_REPAIR_DURATION, type RepairDuration, type RepairUnit } from '@/utils/repairDuration'
import SegmentedControl from './SegmentedControl'

const UNITS: { value: RepairUnit; label: string }[] = [
  { value: 'hours', label: 'Ώρες' },
  { value: 'days', label: 'Ημέρες' },
]

/** What is in the field: a number being typed, and the unit picked. */
export interface RepairDurationDraft { amount: string; unit: RepairUnit }

export const EMPTY_DURATION: RepairDurationDraft = { amount: '', unit: 'days' }

export const durationDraft = (duration: RepairDuration | null | undefined): RepairDurationDraft =>
  duration ? { amount: String(duration.amount), unit: duration.unit } : EMPTY_DURATION

/** The duration typed, or null while it is not one. */
export function durationOf({ amount, unit }: RepairDurationDraft): RepairDuration | null {
  const n = Number(amount)
  return amount && Number.isInteger(n) && n >= 1 && n <= MAX_REPAIR_DURATION[unit] ? { amount: n, unit } : null
}

/** About how long the repair takes: a number, in hours or in days. */
export default function RepairDurationField({ id, value, onChange, disabled }: {
  id: string
  value: RepairDurationDraft
  onChange: (value: RepairDurationDraft) => void
  disabled?: boolean
}) {
  return (
    <div className={`flex items-stretch gap-2 ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        value={value.amount}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, amount: e.target.value.replace(/\D/g, '').slice(0, 2) })}
        placeholder="π.χ. 2"
        className={`${styles.input} !w-24 shrink-0 text-center`}
      />
      <SegmentedControl
        options={UNITS}
        value={value.unit}
        onChange={(unit) => onChange({ ...value, unit: unit as RepairUnit })}
        className="flex-1 max-w-xs"
      />
    </div>
  )
}
