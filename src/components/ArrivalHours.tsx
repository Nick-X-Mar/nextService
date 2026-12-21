'use client'

import { useState } from 'react'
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
  /** The hours were already chosen (an offer being edited): a pick changes its own day only. */
  chosen?: boolean
}

/**
 * From what time the client may bring the car, one hour a day. It is all they
 * see of a day: they pick the day, the garage has picked the hour. Most shops
 * want the same one every day, so the first hour picked, on any day, goes to
 * every day; after that a pick changes its own day only (product rule). With
 * several days the first row sets them all again.
 */
export default function ArrivalHours({ dates, options, value, onChange, disabled, chosen = false }: ArrivalHoursProps) {
  const [firstPick, setFirstPick] = useState(true)
  if (dates.length === 0) return null
  const hours = dates.map((date) => arrivalHour(value, date) ?? '')
  const common = hours.every((hour) => hour === hours[0]) ? hours[0] : ''
  const everyDay = (hour: string) => Object.fromEntries(dates.map((date) => [date, [hour]]))

  function pickDay(date: string, hour: string) {
    // Only while every day still has the one hour they started with.
    onChange(firstPick && !chosen && common ? everyDay(hour) : { ...value, [date]: [hour] })
    setFirstPick(false)
  }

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
          {picker('Ώρα για όλες τις ημέρες', common, (hour) => {
            onChange(everyDay(hour))
            setFirstPick(false)
          }, !common)}
        </div>
      )}
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {dates.map((date, i) => {
          const day = format(new Date(`${date}T00:00:00`), 'EEEE d/M', { locale: el })
          return (
            <li key={date} className="flex items-center justify-between gap-3 rounded-xl bg-surface-container-low px-4 py-2">
              <span className="text-sm font-medium text-on-surface">{day}</span>
              {picker(`Ώρα για ${day}`, hours[i], (hour) => pickDay(date, hour))}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
