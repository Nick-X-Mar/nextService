/**
 * The days a garage can take the car, and from what time on each.
 *
 * An offer carries two related fields:
 *   - `availabilityDates`: ['2026-08-25', ...], the days.
 *   - `availabilitySlots`: { '2026-08-25': ['09:00'] }, for each day the hour
 *     from which the client may bring the car. The garage sets it and the
 *     client only reads it (`arrivalHour`): they pick a day, not an hour.
 *
 * It is a list because until 2026-12 a garage opened several hours a day and
 * the client picked one. On those offers the earliest counts. Older ones still
 * have no entry at all, which means "no hour given", never "no hour free".
 */

import { athensDateTime, isPastAthensDate } from '@/utils/athensTime'

export type AvailabilitySlots = Record<string, string[]>

/** Fallback when a garage has not filled in its working hours. */
export const DEFAULT_DAY_START = '09:00'
export const DEFAULT_DAY_END = '18:00'

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && HHMM.test(value)
}

/** '09:00' → 540. Returns null for anything malformed. */
export function timeToMinutes(time: string): number | null {
  if (!isValidTime(time)) return null
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** From what time the client may bring the car that day, or null when the offer does not say. */
export function arrivalHour(slots: AvailabilitySlots | undefined | null, date: string | null | undefined): string | null {
  const forDate = date ? slots?.[date] : undefined
  if (!Array.isArray(forDate)) return null
  return forDate.filter(isValidTime).sort()[0] ?? null
}

/** When the garage's day starts, for a day it gave no hour of its own. */
export function dayStart(startTime?: string | null): string {
  return isValidTime(startTime) ? startTime : DEFAULT_DAY_START
}

/**
 * The hours a garage can choose from, every half hour of its working day. The
 * end is exclusive: a shop that shuts at 18:00 takes no car at 18:00.
 */
export function arrivalHourOptions(startTime?: string | null, endTime?: string | null): string[] {
  const start = timeToMinutes(dayStart(startTime))!
  const rawEnd = timeToMinutes(endTime || '') ?? timeToMinutes(DEFAULT_DAY_END)!
  // An end typed before the start would leave the list empty with nothing to explain it.
  const end = rawEnd > start ? rawEnd : start + 60
  const hours: string[] = []
  for (let m = start; m < end; m += 30) {
    hours.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  }
  return hours
}

/** One hour for each of the offer's days: of several valid ones the earliest, of days it does not have none. */
export function sanitizeSlots(
  raw: unknown,
  allowedDates: string[]
): AvailabilitySlots {
  if (!raw || typeof raw !== 'object') return {}
  const allowed = new Set(allowedDates)
  const out: AvailabilitySlots = {}

  for (const [date, times] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowed.has(date) || !Array.isArray(times)) continue
    const [earliest] = times.filter(isValidTime).sort()
    if (earliest) out[date] = [earliest]
  }
  return out
}

/** Gives every day without an hour this one, so that no new offer leaves the client guessing. */
export function fillMissingSlots(slots: AvailabilitySlots, dates: string[], hour: string): AvailabilitySlots {
  return Object.fromEntries(dates.map((date) => [date, [arrivalHour(slots, date) ?? hour]]))
}

/** A real calendar date written 'YYYY-MM-DD' ('2026-02-30' is not one). */
export function isValidDate(value: unknown): value is string {
  return typeof value === 'string' && athensDateTime(value, '00:00') !== null
}

/**
 * Validates a list of availability dates from a request body: real dates, none
 * before Athens' today, at most `max` of them. Returns them deduplicated and
 * sorted, or a Greek error message for the API to send back.
 */
export function parseAvailabilityDates(
  raw: unknown,
  max: number
): { dates: string[] } | { error: string } {
  if (raw === undefined || raw === null) return { dates: [] }
  if (!Array.isArray(raw) || !raw.every(isValidDate)) {
    return { error: 'Μη έγκυρες ημερομηνίες διαθεσιμότητας' }
  }
  const dates = Array.from(new Set(raw)).sort()
  if (dates.length > max) {
    return { error: `Μπορείς να δηλώσεις έως ${max} ημερομηνίες` }
  }
  if (dates.some((d) => isPastAthensDate(d))) {
    return { error: 'Μία ή περισσότερες ημερομηνίες έχουν ήδη περάσει' }
  }
  return { dates }
}
