'use client'

import { format } from 'date-fns'
import { el } from 'date-fns/locale'
import { arrivalHour, type AvailabilitySlots } from '@/utils/availabilitySlots'

interface ArrivalHoursProps {
  /** The days picked, as 'yyyy-MM-dd', in order. */
  dates: string[]
  /** What the lists offer: the garage's working day, by the half hour. */
  options: string[]
  value: AvailabilitySlots
  onChange: (next: AvailabilitySlots) => void
  disabled?: boolean
}

/**
 * From what time the client may bring the car, one hour a day. It is all they
 * see of a day: they pick the day, the garage has picked the hour. Most shops
 * want the same one every day, so with several days the first row sets them all.
 */
export default function ArrivalHours({ dates, options, value, onChange, disabled }: ArrivalHoursProps) {
  if (dates.length === 0) return null
  const hours = dates.map((date) => arrivalHour(value, date) ?? '')
  const common = hours.every((hour) => hour === hours[0]) ? hours[0] : ''

  const picker = (label: string, hour: string, onPick: (hour: string) => void, mixed = false) => (
    <select
      aria-label={label}
      value={hour}
      disabled={disabled}
      onChange={(e) => onPick(e.target.value)}
      className="h-11 rounded-xl border-0 bg-surface-container-highest px-3 font-bold text-on-surface focus:ring-2 focus:ring-primary disabled:opacity-50"
    >
      {(mixed || !hour) && <option value="" disabled>{mixed ? 'διάφορες' : 'ώρα'}</option>}
      {[...new Set([...options, ...(hour ? [hour] : [])])].sort().map((option) => (
        <option key={option} value={option}>{option}</option>
      ))}
    </select>
  )

  return (
    <div className="space-y-2">
      {dates.length > 1 && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-primary-fixed/40 px-4 py-2">
          <span className="text-sm font-bold text-on-surface">Όλες οι ημέρες</span>
          {picker('Ώρα για όλες τις ημέρες', common, (hour) =>
            onChange(Object.fromEntries(dates.map((date) => [date, [hour]]))), !common)}
        </div>
      )}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {dates.map((date, i) => {
          const day = format(new Date(`${date}T00:00:00`), 'EEEE d/M', { locale: el })
          return (
            <li key={date} className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-low px-4 py-2">
              <span className="text-sm font-medium text-on-surface">{day}</span>
              {picker(`Ώρα για ${day}`, hours[i], (hour) => onChange({ ...value, [date]: [hour] }))}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
