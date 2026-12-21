'use client'

import { useState } from 'react'
import { DayPicker } from 'react-day-picker'
import { addDays, addMonths, format, isWeekend } from 'date-fns'
import { el } from 'date-fns/locale'
import 'react-day-picker/dist/style.css'
import { DAY_PICKER_LABELS } from '@/lib/day-picker'
import Spinner from '@/components/Spinner'
import Checkbox from '@/components/Checkbox'
import ArrivalHours from '@/components/ArrivalHours'
import RepairDurationField, { EMPTY_DURATION, durationDraft, durationOf } from '@/components/RepairDurationField'
import { arrivalHourOptions, dayStart, fillMissingSlots, sanitizeSlots, type AvailabilitySlots } from '@/utils/availabilitySlots'
import { isPastAthensDate } from '@/utils/athensTime'
import type { RepairDuration } from '@/utils/repairDuration'
import { useToast } from '@/hooks/useToast'

export interface GarageOption {
  id: string
  name: string
  benefits: string[]
  workdayStartTime: string
  workdayEndTime: string
}

/** The offer being edited, as the request page has it. */
export interface EditableOffer {
  id: string
  garageId: string
  garageName: string
  offerAmount: number
  benefits: string[]
  notes?: string
  availabilityDates: string[]
  availabilitySlots?: AvailabilitySlots
  repairDuration?: RepairDuration | null
}

export interface OfferFormValues {
  garageId: string
  price: number
  availabilityDates: string[]
  availabilitySlots: AvailabilitySlots
  benefits: string[]
  repairDuration: RepairDuration | null
  notes: string
}

const fieldClass = 'w-full h-10 px-3 bg-surface-container rounded-lg border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40'
const dayOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * The admin's offer form: a new offer filed for a garage (assign), or a
 * garage's pending offer changed on its behalf (edit), such as new days it
 * gave by phone. `onSubmit` resolves to whether it was saved.
 */
export default function OfferFormModal({ offer, garages, garagesLoading, onClose, onSubmit }: {
  /** Absent: a new offer. */
  offer?: EditableOffer
  garages: GarageOption[]
  garagesLoading: boolean
  onClose: () => void
  onSubmit: (values: OfferFormValues) => Promise<boolean>
}) {
  const toast = useToast()
  const editing = Boolean(offer)
  // The days it still offers; the ones that have passed are of no use to anyone.
  const [keptDates] = useState(() => (offer?.availabilityDates ?? []).filter((date) => !isPastAthensDate(date)))
  const [garageId, setGarageId] = useState(offer?.garageId ?? '')
  const [price, setPrice] = useState(offer ? String(offer.offerAmount) : '')
  const [selectedDates, setSelectedDates] = useState<Date[]>(() => keptDates.map(dayOf))
  const [hours, setHours] = useState<AvailabilitySlots>(offer?.availabilitySlots ?? {})
  const [benefits, setBenefits] = useState<string[]>(offer?.benefits ?? [])
  const [duration, setDuration] = useState(offer ? durationDraft(offer.repairDuration) : EMPTY_DURATION)
  const [notes, setNotes] = useState(offer?.notes ?? '')
  const [saving, setSaving] = useState(false)

  const garage = garages.find((g) => g.id === garageId)
  // What can be ticked: what the garage declares, and what the offer already has.
  const benefitOptions = [...new Set([...(garage?.benefits ?? []), ...(offer?.benefits ?? [])])]
  const dates = selectedDates.map((d) => format(d, 'yyyy-MM-dd')).sort()
  // As on the garage's own form: a day starts with the hour the others have,
  // else with the one the shop opens at.
  const givenHours = sanitizeSlots(hours, dates)
  const distinctHours = [...new Set(Object.values(givenHours).flat())]
  const slots = fillMissingSlots(
    givenHours,
    dates,
    distinctHours.length === 1 ? distinctHours[0] : dayStart(garage?.workdayStartTime)
  )
  const firstDay = addDays(new Date(), 1)
  const lastDay = addMonths(new Date(), 2)

  /** Another garage has other benefits and other hours. */
  function pickGarage(id: string) {
    setGarageId(id)
    setBenefits(garages.find((g) => g.id === id)?.benefits ?? [])
    setHours({})
  }

  async function submit() {
    if (!garageId || !price) {
      toast.warning('Επιλέξτε συνεργείο και τιμή')
      return
    }
    const repairDuration = durationOf(duration)
    if (duration.amount && !repairDuration) {
      toast.warning('Η διάρκεια επισκευής είναι έως 48 ώρες ή 90 ημέρες')
      return
    }
    setSaving(true)
    const saved = await onSubmit({
      garageId,
      price: parseFloat(price),
      availabilityDates: dates,
      availabilitySlots: slots,
      benefits,
      repairDuration,
      notes,
    })
    setSaving(false)
    if (saved) onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={editing ? 'Επεξεργασία προσφοράς' : 'Ανάθεση σε Συνεργείο'}
        className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-bold font-headline text-on-surface mb-1">
          {editing ? 'Επεξεργασία προσφοράς' : 'Ανάθεση σε Συνεργείο'}
        </h2>
        {offer && (
          <p className="text-sm text-on-surface/70 mb-4">
            {offer.garageName}: η αλλαγή γίνεται για λογαριασμό του συνεργείου, και ο πελάτης βλέπει αμέσως τα νέα στοιχεία.
          </p>
        )}

        <div className="space-y-4">
          {!editing && (
            <div>
              <label className="text-xs text-on-surface/60 block mb-1">Συνεργείο</label>
              {garagesLoading ? (
                <div className="h-10 bg-surface-container rounded-lg animate-pulse" />
              ) : (
                <select value={garageId} onChange={(e) => pickGarage(e.target.value)} aria-label="Συνεργείο" className={fieldClass}>
                  <option value="">Επιλέξτε συνεργείο...</option>
                  {garages.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label htmlFor="offer-price" className="text-xs text-on-surface/60 block mb-1">Τιμή (€, χωρίς ΦΠΑ)</label>
            <input
              id="offer-price"
              type="number"
              min="1"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="π.χ. 150"
              className={fieldClass}
            />
          </div>

          {(garage || editing) && (
            <div>
              <p className="text-xs text-on-surface/60 mb-2">Παροχές που θα δει ο πελάτης</p>
              {benefitOptions.length > 0 ? (
                <div className="space-y-2">
                  {benefitOptions.map((benefit) => (
                    <Checkbox
                      key={benefit}
                      label={benefit}
                      checked={benefits.includes(benefit)}
                      onChange={(checked) =>
                        setBenefits((prev) => (checked ? [...prev, benefit] : prev.filter((b) => b !== benefit)))
                      }
                    />
                  ))}
                </div>
              ) : (
                <p className="text-sm text-on-surface/70">Το συνεργείο δεν έχει δηλώσει παροχές.</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="offer-duration" className="text-xs text-on-surface/60 block mb-1">Διάρκεια επισκευής, περίπου (προαιρετικό)</label>
            <RepairDurationField id="offer-duration" value={duration} onChange={setDuration} />
          </div>

          {editing && (
            <div>
              <label htmlFor="offer-notes" className="text-xs text-on-surface/60 block mb-1">Σημείωση του συνεργείου (προαιρετικό)</label>
              <textarea
                id="offer-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
                rows={3}
                className="w-full px-3 py-2 bg-surface-container rounded-lg border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          )}

          <div>
            <label className="text-xs text-on-surface/60 block mb-1">Διαθέσιμες ημ/νίες (έως 2 μήνες, Σαββατοκύριακα με απαλό χρώμα)</label>
            <div className="flex justify-center mt-2">
              <DayPicker
                mode="multiple"
                selected={selectedDates}
                onSelect={(picked) => setSelectedDates(picked || [])}
                locale={el}
                // Today stays only if the offer already had it.
                disabled={[
                  (day: Date) => day < firstDay && !keptDates.includes(format(day, 'yyyy-MM-dd')),
                  { after: lastDay },
                ]}
                modifiers={{ weekend: isWeekend }}
                defaultMonth={selectedDates[0] ?? firstDay}
                toDate={lastDay}
                className="border border-outline-variant/20 rounded-xl p-3 bg-surface-container-lowest"
                modifiersClassNames={{
                  selected: '!bg-primary !text-on-primary hover:!bg-primary/90 !rounded-lg',
                  today: '!font-bold !text-primary',
                  weekend: 'bg-primary-fixed/40 rounded-lg'
                }}
                styles={{ caption_label: { fontWeight: 700 } }}
                labels={DAY_PICKER_LABELS}
              />
            </div>
            {offer && offer.availabilityDates.length > keptDates.length && (
              <p className="text-xs text-on-surface/60 mt-2">
                {offer.availabilityDates.length - keptDates.length === 1
                  ? 'Μία ημέρα της προσφοράς έχει περάσει και φεύγει.'
                  : `${offer.availabilityDates.length - keptDates.length} ημέρες της προσφοράς έχουν περάσει και φεύγουν.`}
              </p>
            )}
            {dates.length > 0 && (
              <div className="mt-4">
                <p className="text-xs text-on-surface/60 mb-2">
                  Από τι ώρα φέρνει ο πελάτης το αυτοκίνητο
                  {!editing && dates.length > 1 && '. Η πρώτη ώρα που διαλέγετε μπαίνει σε όλες τις ημέρες· μετά αλλάζει μόνο όποια αλλάξετε.'}
                </p>
                <ArrivalHours
                  dates={dates}
                  options={arrivalHourOptions(garage?.workdayStartTime, garage?.workdayEndTime)}
                  value={slots}
                  onChange={setHours}
                  chosen={editing}
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-sm text-on-surface/70 hover:text-on-surface transition-colors">
            Ακύρωση
          </button>
          <button
            onClick={submit}
            disabled={saving || !garageId || !price}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {saving && <Spinner size="sm" />}
            {editing ? (saving ? 'Αποθήκευση...' : 'Αποθήκευση') : (saving ? 'Ανάθεση...' : 'Ανάθεση & Ειδοποίηση')}
          </button>
        </div>
      </div>
    </div>
  )
}
