'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ServiceVehicleCard, LicensePhotoCard, Spinner, ArrivalHours, RepairDurationField, PhotoViewer } from '@/components'
import { EMPTY_DURATION, durationDraft, durationOf } from '@/components/RepairDurationField'
import {
  arrivalHourOptions,
  dayStart,
  fillMissingSlots,
  sanitizeSlots,
  type AvailabilitySlots,
} from '@/utils/availabilitySlots'
import { MAX_REPAIR_DURATION, repairDurationLabel, type RepairDuration } from '@/utils/repairDuration'
import { athensToday, isPastAthensDate } from '@/utils/athensTime'
import { useNavigation } from '@/hooks/useNavigation'
import { useAsyncTask } from '@/hooks/useAsyncTask'
import { useToast } from '@/hooks/useToast'
import { useNotifications } from '@/contexts/NotificationsContext'
import { styles } from '@/styles/styles'
import { OfferStatus, ServiceRequestStatus } from '@/types/statuses'
import Icon from '@/components/ui/Icon'
import { DayPicker } from 'react-day-picker'
import { DAY_PICKER_LABELS } from '@/lib/day-picker'
import { addDays, addMonths, isWeekend, format } from 'date-fns'
import { el } from 'date-fns/locale'
import 'react-day-picker/dist/style.css'
import { isGarageInactive } from '../../../components/garageInactive'
import AssignedElsewhere, { isAssignedElsewhere } from '../../../components/AssignedElsewhere'
import { clientViewedLabel, formatAppointment, garageOfferState, offerStatusClass, offerStatusLabel } from '../../../components/offerStatus'
import { clientDisplayName } from '../../../components/clientLabel'

/**
 * Only the garage that won the job gets the client's surname and contact
 * details; while it is quoting it sees the first name alone. So every field
 * here may be missing.
 */
interface Client {
  firstName?: string
  lastName?: string
  phoneNumber?: string
  email?: string
}

interface Vehicle {
  brand: string
  model: string
  year: number
  licensePlate?: string
  engineCC?: string
  engineNumber?: string
  modelYear?: string
  fuelType?: string
  vinNumber?: string
  color?: string
  nickname?: string
  is4x4?: boolean
  isAutomatic?: boolean
  isTurbo?: boolean
  /** Presigned by the API — short-lived, never stored. */
  licensePhotoUrl?: string | null
}

interface ServiceRequest {
  id: string
  description: string
  category: string
  status: string
  createdAt: string
  estimatedCost?: number | null
  acceptedOfferId?: string | null
  client: Client | null
  vehicle: Vehicle | null
  photoUrls?: string[]
}

interface Garage {
  id: string
  companyName: string
  phoneNumber: string
  email: string
  address: string
  benefits?: string[]
}

/** The garage's own offer on this request, as the API stores it. */
interface StoredOffer {
  id: string
  offerNumber?: string
  offerAmount: number
  status: OfferStatus
  createdAt?: string
  benefits?: string[]
  notes?: string
  repairDuration?: RepairDuration | null
  clientViewedAt?: string
  availabilityDates?: string[]
  availabilitySlots?: AvailabilitySlots
  clientAvailabilityDates?: string[]
  clientAvailabilityProposedAt?: string
  appointmentDate?: string
  appointmentTime?: string | null
}

/** What was last saved — the yardstick for "has the garage changed anything?". */
interface SavedOffer {
  offerAmount: number
  benefits: string[]
  notes: string
  repairDuration: RepairDuration | null
  availabilityDates: string[]
  availabilitySlots: AvailabilitySlots
}

interface OfferPageProps {
  garageId: string
  requestId: string
}

const toDate = (date: string) => new Date(`${date}T00:00:00`)

const MAX_NOTES = 500

/** What the garage last quoted for this job on this car, to start the field from. */
interface AmountSuggestion {
  amount: number
  repairDuration?: RepairDuration | null
  quotedAt: string | null
}

/** Order-insensitive fingerprint of a slot map, for change detection. */
const slotsKey = (slots: AvailabilitySlots) =>
  JSON.stringify(
    Object.keys(slots)
      .sort()
      .map((date) => [date, [...slots[date]].sort()])
  )

const sameList = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false
  const sortedB = [...b].sort()
  return [...a].sort().every((v, i) => v === sortedB[i])
}

/**
 * Old data can hold several offers by one garage on a request (offer ids were
 * random before the API made them one-per-garage). The one that matters is the
 * accepted one, else the live one, newest first — never simply whichever the
 * index happened to return first.
 */
function pickCurrentOffer(offers: StoredOffer[]): StoredOffer | null {
  const rank = (o: StoredOffer) =>
    o.status === OfferStatus.ACCEPTED ? 0 : o.status === OfferStatus.PENDING ? 1 : 2
  return (
    [...offers].sort(
      (a, b) => rank(a) - rank(b) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    )[0] ?? null
  )
}

export default function OfferPage({ garageId, requestId }: OfferPageProps) {
  const [serviceRequest, setServiceRequest] = useState<ServiceRequest | null>(null)
  const [garage, setGarage] = useState<Garage | null>(null)
  const [offerNumber, setOfferNumber] = useState<string | undefined>()
  const [estimatedCost, setEstimatedCost] = useState(0)
  const [photoIndex, setPhotoIndex] = useState<number | null>(null)
  const [offerAmount, setOfferAmount] = useState(0)
  const [selectedBenefits, setSelectedBenefits] = useState<string[]>([])
  const [notes, setNotes] = useState('')
  const [duration, setDuration] = useState(EMPTY_DURATION)
  // Set only when the amount field was filled from it, so the hint says so.
  const [suggestion, setSuggestion] = useState<AmountSuggestion | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  // The API refused this garage as not (or no longer) approved.
  const [inactive, setInactive] = useState(false)
  // Another garage got the job: the request is gone for this garage.
  const [assignedElsewhere, setAssignedElsewhere] = useState(false)

  const [existingOffer, setExistingOffer] = useState<StoredOffer | null>(null)
  const [savedOffer, setSavedOffer] = useState<SavedOffer | null>(null)
  const [selectedDates, setSelectedDates] = useState<Date[]>([])
  // From what time the car may come, per day. A day with no entry is one the
  // garage has not touched: `cleanSlots` gives it the usual hour.
  const [availabilitySlots, setAvailabilitySlots] = useState<AvailabilitySlots>({})
  // The garage's own working day is what the hours are chosen from.
  const [workdayHours, setWorkdayHours] = useState<{ start?: string; end?: string }>({})
  const [clientAvailabilityDates, setClientAvailabilityDates] = useState<string[]>([])

  const { navigate, isNavigating } = useNavigation()
  const { run, isPending } = useAsyncTask()
  const { showToast } = useToast()
  const { refresh: refreshNotifications } = useNotifications()

  // Sorted, so the hours read in date order.
  const selectedDateStrings = useMemo(
    () => selectedDates.map(d => format(d, 'yyyy-MM-dd')).sort(),
    [selectedDates]
  )
  const hourOptions = useMemo(
    () => arrivalHourOptions(workdayHours.start, workdayHours.end),
    [workdayHours]
  )
  // The hour a day starts with: the one the other days have, when they all
  // have the same, else when the shop opens.
  const usualHour = useMemo(() => {
    const given = new Set(Object.values(sanitizeSlots(availabilitySlots, selectedDateStrings)).flat())
    return given.size === 1 ? [...given][0] : dayStart(workdayHours.start)
  }, [availabilitySlots, selectedDateStrings, workdayHours])
  const cleanSlots = useMemo(
    () => fillMissingSlots(sanitizeSlots(availabilitySlots, selectedDateStrings), selectedDateStrings, usualHour),
    [availabilitySlots, selectedDateStrings, usualHour]
  )
  // Bookable from tomorrow, counted from Athens' today rather than the device's.
  const firstBookableDay = useMemo(() => addDays(toDate(athensToday()), 1), [])
  const lastBookableDay = useMemo(() => addMonths(firstBookableDay, 2), [firstBookableDay])

  const isAccepted = existingOffer?.status === OfferStatus.ACCEPTED
  // An offer the client has answered (or that lost to another garage) is a
  // record, not a draft: the API refuses to change it, so the form stops
  // pretending it can.
  const offerLocked = !!existingOffer && existingOffer.status !== OfferStatus.PENDING
  // Judged on the request, not only on the offer: an offer can still read
  // "pending" on a request that was cancelled or booked elsewhere, and every
  // save on it would only bounce off the API's 409.
  const requestClosed = !!serviceRequest && serviceRequest.status !== ServiceRequestStatus.PENDING
  const readOnly = offerLocked || requestClosed
  const offerState = garageOfferState(existingOffer?.status, serviceRequest, existingOffer?.id)
  const clientName = clientDisplayName(serviceRequest?.client)

  const dashboardHref = `/garage-dashboard/${garageId}/`
  const offersHref = `/garage-dashboard/${garageId}/?tab=offers`
  const backHref = isAccepted
    ? `/garage-dashboard/${garageId}/?tab=appointments`
    : existingOffer
      ? offersHref
      : `/garage-dashboard/${garageId}/?tab=requests`
  const chatHref = `/garage-dashboard/${garageId}/chat/${requestId}/`

  // Seeing the accepted offer, or the dates the client proposed on a live one,
  // is what clears that alert. Keyed on the proposal's timestamp so a newer
  // proposal clears again, but an edit of the offer itself does not re-post.
  const seenOfferId = existingOffer?.id
  const seenKind =
    existingOffer?.status === OfferStatus.ACCEPTED
      ? 'accepted'
      : existingOffer?.status === OfferStatus.PENDING && (existingOffer.clientAvailabilityDates?.length ?? 0) > 0
        ? 'dates'
        : null
  const proposedAt = existingOffer?.clientAvailabilityProposedAt
  useEffect(() => {
    if (!seenOfferId || !seenKind) return
    fetch('/api/notifications/seen/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: seenKind, id: seenOfferId }),
    })
      .then(() => refreshNotifications())
      .catch(() => { /* stale banner only */ })
  }, [seenOfferId, seenKind, proposedAt, refreshNotifications])

  /** Puts a stored offer into the form, and remembers it as the saved state. */
  const applyOffer = useCallback((stored: StoredOffer) => {
    // Days that have passed can no longer be booked, and the API refuses to
    // save them — they would only block the next edit.
    const liveDates = (stored.availabilityDates ?? []).filter((d) => !isPastAthensDate(d)).sort()
    const liveSlots = sanitizeSlots(stored.availabilitySlots, liveDates)

    setExistingOffer(stored)
    setOfferNumber(stored.offerNumber)
    setOfferAmount(stored.offerAmount)
    setSelectedBenefits(stored.benefits ?? [])
    setNotes(stored.notes ?? '')
    setDuration(durationDraft(stored.repairDuration))
    setSuggestion(null)
    setSelectedDates(liveDates.map(toDate))
    setAvailabilitySlots(liveSlots)
    setClientAvailabilityDates(stored.clientAvailabilityDates ?? [])
    setSavedOffer({
      offerAmount: stored.offerAmount,
      benefits: stored.benefits ?? [],
      notes: stored.notes ?? '',
      repairDuration: stored.repairDuration ?? null,
      availabilityDates: liveDates,
      availabilitySlots: liveSlots,
    })
  }, [])

  /**
   * `silent` reloads in place — after a conflict the garage should see the
   * offer change under it, not the whole page blank out to a spinner.
   */
  const loadData = useCallback(async (silent = false) => {
    try {
      if (!silent) setIsLoading(true)

      const [requestResponse, garageResponse, offersResponse, suggestionResponse] = await Promise.all([
        // viewerGarageId is for the GDPR audit log.
        fetch(`/api/requests/${requestId}/?viewerGarageId=${garageId}`),
        fetch(`/api/garage/${garageId}/`),
        fetch(`/api/offers/?serviceRequestId=${requestId}&garageId=${garageId}`),
        // A reload after a save has the offer itself; the suggestion is for a first quote.
        silent ? null : fetch(`/api/garage/offer-suggestion/?requestId=${requestId}`).catch(() => null),
      ])
      const [requestData, garageData, offersData, suggestionData] = await Promise.all([
        requestResponse.json().catch(() => null),
        garageResponse.json().catch(() => null),
        offersResponse.json().catch(() => null),
        suggestionResponse?.ok ? suggestionResponse.json().catch(() => null) : null,
      ])

      if (isGarageInactive(requestResponse, requestData) || isGarageInactive(offersResponse, offersData)) {
        setInactive(true)
        return
      }

      if (isAssignedElsewhere(requestResponse, requestData)) {
        setAssignedElsewhere(true)
        return
      }

      if (requestResponse.ok && requestData?.success) {
        setServiceRequest(requestData.request)
        setEstimatedCost(requestData.request.estimatedCost || 0)
      }

      if (garageResponse.ok && garageData?.success) {
        setGarage(garageData.garage)
        setWorkdayHours({
          start: garageData.garage.workdayStartTime,
          end: garageData.garage.workdayEndTime,
        })
        // A new offer starts with every benefit the garage offers ticked.
        if (garageData.garage.benefits?.length > 0) {
          setSelectedBenefits(garageData.garage.benefits)
        }
      }

      const current = offersResponse.ok && offersData?.success ? pickCurrentOffer(offersData.offers ?? []) : null
      if (current) {
        applyOffer(current)
      } else if (typeof suggestionData?.suggestion?.amount === 'number') {
        // A first quote starts from what this garage charged the last time
        // for the same job on the same car; the hint under the field says so.
        setOfferAmount(suggestionData.suggestion.amount)
        setDuration(durationDraft(suggestionData.suggestion.repairDuration))
        setSuggestion(suggestionData.suggestion)
      }
    } catch (error) {
      console.error('Error loading data:', error)
    } finally {
      setIsLoading(false)
    }
  }, [garageId, requestId, applyOffer])

  useEffect(() => {
    loadData()
  }, [loadData])

  /**
   * The API answered 409: the client accepted or another garage won while this
   * page was open, the request closed, or an offer already exists. Reload so
   * the page shows what is actually true, and say why nothing was saved.
   */
  const handleConflict = async (message?: string) => {
    showToast({
      type: 'warning',
      title: 'Η προσφορά δεν αποθηκεύτηκε',
      message: message || 'Η προσφορά άλλαξε στο μεταξύ. Δες την τρέχουσα κατάστασή της.',
      duration: 6000,
    })
    await loadData(true)
  }

  /** Common handling of a write's response; returns the body on success. */
  const readWrite = async (response: Response, failureTitle: string) => {
    const data = await response.json().catch(() => null)
    if (isGarageInactive(response, data)) {
      setInactive(true)
      return null
    }
    if (response.status === 409) {
      await handleConflict(data?.error)
      return null
    }
    if (!response.ok || !data?.success) {
      showToast({
        type: 'error',
        title: failureTitle,
        message: data?.error || 'Δεν ήταν δυνατή η σύνδεση με τον διακομιστή',
        duration: 5000,
      })
      return null
    }
    return data
  }

  /**
   * Adding a date the client proposed saves at once, but only that date: the
   * saved offer gains the day (from the usual hour), while any
   * unsaved edits in the form stay unsaved.
   */
  const addClientDate = (dateStr: string) => run(`client-date-${dateStr}`, async () => {
    if (!existingOffer || !savedOffer || readOnly) return
    if (selectedDateStrings.includes(dateStr)) return

    const nextDates = Array.from(new Set([...savedOffer.availabilityDates, dateStr])).sort()
    const nextSlots = { ...savedOffer.availabilitySlots, [dateStr]: [usualHour] }

    try {
      const response = await fetch('/api/offers/', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: existingOffer.id,
          offerAmount: savedOffer.offerAmount,
          availabilityDates: nextDates,
          availabilitySlots: nextSlots,
        }),
      })
      const data = await readWrite(response, 'Η ημερομηνία δεν προστέθηκε')
      if (!data) return

      setExistingOffer(data.offer)
      setSavedOffer((prev) => prev && { ...prev, availabilityDates: nextDates, availabilitySlots: nextSlots })
      setSelectedDates((prev) =>
        prev.some((d) => format(d, 'yyyy-MM-dd') === dateStr) ? prev : [...prev, toDate(dateStr)]
      )
      setAvailabilitySlots((prev) => ({ ...prev, [dateStr]: [usualHour] }))
      showToast({
        type: 'success',
        title: 'Η ημερομηνία προστέθηκε',
        message: `Ο πελάτης βλέπει ότι μπορεί να φέρει το αυτοκίνητο από τις ${usualHour}.`,
        duration: 4000,
      })
    } catch (error) {
      console.error('Error updating availability:', error)
      showToast({ type: 'error', title: 'Η ημερομηνία δεν προστέθηκε', message: 'Δοκίμασε ξανά.' })
    }
  })

  const handleOfferAmountChange = (value: string) => {
    setOfferAmount(parseInt(value) || 0)
  }

  const hasChanges = () => {
    if (!savedOffer) return true
    if (offerAmount !== savedOffer.offerAmount) return true
    if (!sameList(selectedBenefits, savedOffer.benefits)) return true
    if (notes.trim() !== savedOffer.notes) return true
    if (repairDurationLabel(durationOf(duration)) !== repairDurationLabel(savedOffer.repairDuration)) return true
    if (!sameList(selectedDateStrings, savedOffer.availabilityDates)) return true
    return slotsKey(cleanSlots) !== slotsKey(savedOffer.availabilitySlots)
  }

  const handleSendOffer = async () => {
    if (offerAmount <= 0) {
      showToast({
        type: 'error',
        title: 'Ατελής συμπλήρωση',
        message: 'Συμπλήρωσε το πεδίο «Ποσό Προσφοράς»',
        duration: 4000
      })
      return
    }

    const repairDuration = durationOf(duration)
    if (!repairDuration) {
      showToast({
        type: 'error',
        title: 'Ατελής συμπλήρωση',
        message: `Συμπλήρωσε πόσο διαρκεί περίπου η επισκευή (έως ${MAX_REPAIR_DURATION.hours} ώρες ή ${MAX_REPAIR_DURATION.days} ημέρες).`,
        duration: 5000
      })
      return
    }

    const dates = selectedDateStrings.filter((d) => !isPastAthensDate(d))
    if (dates.length === 0) {
      showToast({
        type: 'error',
        title: 'Ατελής συμπλήρωση',
        message: 'Διάλεξε τουλάχιστον μία ημερομηνία διαθεσιμότητας',
        duration: 4000
      })
      return
    }

    const slots = sanitizeSlots(cleanSlots, dates)

    try {
      const response = existingOffer
        ? await fetch('/api/offers/', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              offerId: existingOffer.id,
              offerAmount,
              benefits: selectedBenefits,
              notes: notes.trim(),
              repairDuration,
              availabilityDates: dates,
              availabilitySlots: slots,
            }),
          })
        : await fetch('/api/offers/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              serviceRequestId: requestId,
              offerAmount,
              benefits: selectedBenefits,
              notes: notes.trim(),
              repairDuration,
              availabilityDates: dates,
              availabilitySlots: slots,
            }),
          })

      const data = await readWrite(
        response,
        existingOffer ? 'Σφάλμα ενημέρωσης' : 'Σφάλμα αποστολής'
      )
      if (!data) return

      applyOffer(data.offer)
      showToast({
        type: 'success',
        title: existingOffer ? 'Η προσφορά ενημερώθηκε' : 'Η προσφορά στάλθηκε',
        message: existingOffer
          ? 'Ο πελάτης βλέπει πλέον τη νέα σου προσφορά.'
          : 'Θα ειδοποιηθεί ο πελάτης.',
        duration: 3000
      })
      navigate(offersHref)
    } catch (error) {
      console.error('Error sending offer:', error)
      showToast({
        type: 'error',
        title: 'Σφάλμα συστήματος',
        message: 'Παρουσιάστηκε απροσδόκητο σφάλμα. Δοκίμασε ξανά.',
        duration: 5000
      })
    }
  }

  const isSubmitting = isPending('submit') || isNavigating(offersHref)
  const canSubmit = !isSubmitting && (!existingOffer || hasChanges())

  if (assignedElsewhere) return <AssignedElsewhere garageId={garageId} requestId={requestId} />

  if (isLoading) {
    return (
      <div className={styles.pageCenter}>
        <div className="text-center">
          <div className={styles.loadingSpinner}></div>
          <p className={styles.bodyText}>Φόρτωση...</p>
        </div>
      </div>
    )
  }

  if (inactive) {
    return (
      <div className={styles.pageCenter}>
        <div className="text-center max-w-sm px-5">
          <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mx-auto mb-4">
            <Icon name="hourglass_top" filled size="lg" className="text-amber-600" />
          </div>
          <h2 className={`${styles.sectionTitle} mb-2`}>Ο λογαριασμός σου εξετάζεται</h2>
          <p className={`${styles.bodyText} mb-6`}>
            Θα βλέπεις αιτήματα και θα στέλνεις προσφορές μόλις εγκριθεί το συνεργείο σου.
          </p>
          <button
            onClick={() => navigate(dashboardHref)}
            disabled={isNavigating(dashboardHref)}
            className={`${styles.btnOutline} mx-auto`}
          >
            {isNavigating(dashboardHref) ? <Spinner size="sm" /> : <Icon name="arrow_back" size="sm" />}
            Κατάσταση αίτησης
          </button>
        </div>
      </div>
    )
  }

  if (!serviceRequest || !garage) {
    return (
      <div className={styles.pageCenter}>
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-surface-container flex items-center justify-center mx-auto mb-4">
            <Icon name="error" size="lg" className="text-tertiary" />
          </div>
          <h2 className={`${styles.sectionTitle} mb-2`}>Σφάλμα</h2>
          <p className={`${styles.bodyText} mb-6`}>Δεν ήταν δυνατή η φόρτωση των δεδομένων.</p>
          <button
            onClick={() => navigate(backHref)}
            disabled={isNavigating(backHref)}
            className={`${styles.btnOutline} mx-auto`}
          >
            {isNavigating(backHref) ? <Spinner size="sm" /> : <Icon name="arrow_back" size="sm" />}
            Επιστροφή
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.pageWrapper}>
      {/* Header */}
      <div className="bg-surface-container-lowest border-b border-outline-variant/10 sticky top-16 z-20">
        <div className="max-w-3xl mx-auto px-5 md:px-8">
          <div className="flex items-center gap-4 py-4">
            <button
              onClick={() => navigate(backHref)}
              disabled={isNavigating(backHref)}
              aria-label="Επιστροφή"
              className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-highest transition-colors active:scale-95 disabled:opacity-70"
            >
              {isNavigating(backHref)
                ? <Spinner size="sm" className="text-on-surface" />
                : <Icon name="arrow_back" size="sm" className="text-on-surface" />}
            </button>
            <div className="flex-1">
              <h1 className="text-xl font-bold text-on-surface">
                {!existingOffer ? 'Νέα Προσφορά' : readOnly ? 'Η προσφορά σου' : 'Ενημέρωση Προσφοράς'}
              </h1>
              <p className="text-xs text-secondary">
                {[
                  [serviceRequest.vehicle?.brand, serviceRequest.vehicle?.model].filter(Boolean).join(' '),
                  clientName,
                ].filter(Boolean).join(' — ')}
              </p>
            </div>
            {!isAccepted && (
              <button
                onClick={() => navigate(chatHref)}
                disabled={isNavigating(chatHref)}
                aria-label="Άνοιγμα συνομιλίας"
                className="w-10 h-10 rounded-full machined-gradient flex items-center justify-center shadow-lg shadow-primary/20 active:scale-95 transition-transform disabled:opacity-70"
              >
                {isNavigating(chatHref)
                  ? <Spinner size="sm" className="text-on-primary" />
                  : <Icon name="chat" size="sm" className="text-on-primary" filled />}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-3xl mx-auto px-5 md:px-8 py-6 space-y-5">

        {/* Confidentiality notice — GDPR obligation reminder for garages */}
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3">
          <Icon name="shield_lock" className="text-amber-700 mt-0.5 flex-shrink-0" size="sm" />
          <div className="flex-1">
            <p className="text-xs font-bold text-amber-900 mb-1">Εμπιστευτικά στοιχεία πελάτη</p>
            <p className="text-xs text-amber-800 leading-snug">
              Τα στοιχεία επικοινωνίας και οχήματος του πελάτη είναι εμπιστευτικά και προστατεύονται από τον GDPR. Επιτρέπεται η χρήση τους <strong>μόνο</strong> για το συγκεκριμένο αίτημα service. Απαγορεύεται η αποθήκευση, η χρήση για marketing ή η μεταβίβαση σε τρίτους.
            </p>
          </div>
        </div>

        {/* Booked appointment — first thing the winning garage needs to see. */}
        {isAccepted && existingOffer?.appointmentDate && (
          <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center flex-shrink-0">
              <Icon name="event_available" filled size="md" className="text-green-700" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.1em] text-green-700">Ραντεβού</p>
              <p className="text-base font-bold text-green-900">
                {formatAppointment(existingOffer.appointmentDate, existingOffer.appointmentTime)}
              </p>
            </div>
          </div>
        )}

        {/* Client Details Section */}
        <div className={styles.card}>
          <p className={`${styles.labelUpper} mb-4`}>Στοιχεία Πελάτη</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center flex-shrink-0">
                <Icon name="person" size="sm" className="text-primary" filled />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.1em] text-on-surface-variant">
                  {serviceRequest.client?.lastName ? 'Ονοματεπώνυμο' : 'Όνομα'}
                </p>
                <p className="text-sm font-bold text-on-surface">{clientName}</p>
              </div>
            </div>
            {serviceRequest.client?.phoneNumber && (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center flex-shrink-0">
                  <Icon name="call" size="sm" className="text-primary" filled />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.1em] text-on-surface-variant">Τηλέφωνο</p>
                  <p className="text-sm font-bold text-on-surface">{serviceRequest.client.phoneNumber}</p>
                </div>
              </div>
            )}
            {serviceRequest.client?.email && (
              <div className="flex items-center gap-3 sm:col-span-2">
                <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center flex-shrink-0">
                  <Icon name="mail" size="sm" className="text-primary" filled />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.1em] text-on-surface-variant">Email</p>
                  <p className="text-sm font-bold text-on-surface">{serviceRequest.client.email}</p>
                </div>
              </div>
            )}
          </div>
          {!readOnly && !serviceRequest.client?.phoneNumber && (
            <p className={`${styles.smallText} mt-4`}>
              Το τηλέφωνο και τα υπόλοιπα στοιχεία του πελάτη εμφανίζονται μόλις αποδεχτεί την προσφορά σου. Μέχρι τότε, μίλησε μαζί του μέσα από τη συνομιλία.
            </p>
          )}
        </div>

        {/* Request Details Section */}
        <ServiceVehicleCard
          serviceDescription={serviceRequest.description}
          category={serviceRequest.category}
          estimatedCost={serviceRequest.estimatedCost ?? undefined}
          vehicle={{
            brand: serviceRequest.vehicle?.brand ?? '',
            model: serviceRequest.vehicle?.model ?? '',
            engineCC: serviceRequest.vehicle?.engineCC,
            modelYear: serviceRequest.vehicle?.modelYear,
            year: serviceRequest.vehicle?.year,
            fuelType: serviceRequest.vehicle?.fuelType,
            isAutomatic: serviceRequest.vehicle?.isAutomatic,
            is4x4: serviceRequest.vehicle?.is4x4,
            isTurbo: serviceRequest.vehicle?.isTurbo,
            vinNumber: serviceRequest.vehicle?.vinNumber,
            engineNumber: serviceRequest.vehicle?.engineNumber,
            color: serviceRequest.vehicle?.color,
            nickname: serviceRequest.vehicle?.nickname
          }}
          photoCount={serviceRequest.photoUrls?.length || 0}
          showEstimatedCost={false}
        />

        {/* The άδεια the customer photographed — often the only place the πλαίσιο
            and the αρ. κινητήρα exist, since the form stops asking once it's there. */}
        <LicensePhotoCard url={serviceRequest.vehicle?.licensePhotoUrl} />

        {/* Photos */}
        {serviceRequest.photoUrls && serviceRequest.photoUrls.length > 0 && (
          <div className={styles.card}>
            <div className="flex items-center gap-2 mb-4">
              <Icon name="photo_library" size="md" className="text-primary" filled />
              <p className={styles.labelUpper}>Φωτογραφίες ({serviceRequest.photoUrls.length})</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {serviceRequest.photoUrls.map((url: string, index: number) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setPhotoIndex(index)}
                  className="relative aspect-square bg-surface-container rounded-xl overflow-hidden hover:opacity-90 transition-opacity active:scale-95"
                  aria-label={`Άνοιγμα φωτογραφίας ${index + 1}`}
                >
                  <Image
                    src={url}
                    alt={`Φωτογραφία ${index + 1}`}
                    fill
                    sizes="(max-width: 640px) 50vw, 33vw"
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
            {photoIndex !== null && (
              <PhotoViewer
                photos={serviceRequest.photoUrls.map((url: string, i: number) => ({ url, alt: `Φωτογραφία ${i + 1}` }))}
                startIndex={photoIndex}
                onClose={() => setPhotoIndex(null)}
              />
            )}
          </div>
        )}

        {/* Offer Section */}
        <div className={styles.card}>
          <div className="flex items-center gap-2 mb-5">
            <Icon name="request_quote" size="md" className="text-primary" filled />
            <p className={styles.labelUpper}>Προσφορά</p>
          </div>

          {/* What you charge and how long you keep the car. The offer number is minted on
              save and the estimate only exists for cars we have quoted before, so both
              used to sit here as greyed-out noise ("Αυτόματα", "0 EUR"). They show only
              when they actually say something. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="offer-amount" className={`${styles.label} mb-2 block`}>
                Ποσό Προσφοράς χωρίς ΦΠΑ <span className="text-tertiary">*</span>
              </label>
              <input
                id="offer-amount"
                type="number"
                inputMode="decimal"
                value={offerAmount || ''}
                onChange={(e) => handleOfferAmountChange(e.target.value)}
                placeholder="Ποσό σε €, χωρίς ΦΠΑ"
                className={styles.input}
                required
                disabled={readOnly}
              />
            </div>

            {/* A closed offer from before the question was asked has no answer to show. */}
            {(!readOnly || existingOffer?.repairDuration) && (
              <div>
                <label htmlFor="repair-duration" className={`${styles.label} mb-2 block`}>
                  Πόσο διαρκεί περίπου η επισκευή; <span className="text-tertiary">*</span>
                </label>
                <RepairDurationField id="repair-duration" value={duration} onChange={setDuration} disabled={readOnly} />
              </div>
            )}

            {offerNumber && (
              <div>
                <label htmlFor="offer-number" className={`${styles.label} mb-2 block`}>Αριθμός Προσφοράς</label>
                <input
                  id="offer-number"
                  value={offerNumber}
                  readOnly
                  className={`${styles.input} !bg-surface-container !text-secondary`}
                />
              </div>
            )}
          </div>

          {suggestion && offerAmount === suggestion.amount && (
            <p className="mt-3 text-xs text-on-surface-variant flex items-start gap-1" data-testid="offer-amount-suggestion">
              <Icon name="history" size="sm" className="text-on-surface-variant/70 shrink-0" />
              <span>
                Συμπληρώθηκε από την προσφορά σου
                {suggestion.quotedAt
                  ? ` της ${new Date(suggestion.quotedAt).toLocaleDateString('el-GR', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Athens' })}`
                  : ''}{' '}
                για την ίδια εργασία στο ίδιο μοντέλο. Άλλαξέ το αν χρειάζεται.
              </span>
            </p>
          )}

          <div className="mt-5">
            <label htmlFor="offer-notes" className={`${styles.label} mb-2 block`}>
              Σημείωση προς τον πελάτη
            </label>
            <textarea
              id="offer-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, MAX_NOTES))}
              rows={3}
              maxLength={MAX_NOTES}
              placeholder="π.χ. Περιλαμβάνει γνήσια ανταλλακτικά και εργασία."
              className={`${styles.input} resize-none`}
              disabled={readOnly}
            />
            <p className="mt-1 text-[11px] text-on-surface-variant flex justify-between gap-2">
              <span>Προαιρετικό. Τι περιλαμβάνει η τιμή, τι ανταλλακτικά.</span>
              <span className="tabular-nums shrink-0">{notes.length}/{MAX_NOTES}</span>
            </p>
          </div>

          {estimatedCost > 0 && (
            <p className="mt-4 text-xs text-on-surface-variant flex items-center gap-1">
              <Icon name="info" size="sm" className="text-on-surface-variant/70" />
              Ο πελάτης είδε ενδεικτική εκτίμηση από {estimatedCost}€ + ΦΠΑ, με βάση αντίστοιχες
              εργασίες που έχουμε αναλάβει.
            </p>
          )}
        </div>

        {/* Availability Calendar Section */}
        <div className={styles.card}>
          <div className="flex items-center gap-2 mb-2">
            <Icon name="calendar_month" size="md" className="text-primary" filled />
            <p className={styles.labelUpper}>
              Διαθεσιμότητα <span className="text-tertiary">*</span>
            </p>
          </div>
          <p className="text-xs text-secondary mb-5">
            Διάλεξε τις ημέρες που μπορείς να δεχτείς το όχημα (έως 2 μήνες). Τα Σαββατοκύριακα
            ξεχωρίζουν με πιο απαλό χρώμα.
          </p>

          {/* p-2 on narrow phones: react-day-picker's grid has a fixed minimum
              width, so a full 1rem of padding per side tipped the calendar past
              a 320px screen and made the whole page scroll sideways. */}
          <div className={`flex justify-center ${readOnly ? 'opacity-50 pointer-events-none' : ''}`}>
            <DayPicker
              mode="multiple"
              selected={selectedDates}
              onSelect={readOnly ? undefined : (dates) => setSelectedDates(dates || [])}
              locale={el}
              disabled={[
                { before: firstBookableDay },
                { after: lastBookableDay }
              ]}
              modifiers={{ weekend: isWeekend }}
              fromDate={firstBookableDay}
              toDate={lastBookableDay}
              className="border border-outline-variant/20 rounded-xl p-2 sm:p-4 bg-surface-container-lowest max-w-full"
              modifiersClassNames={{
                selected: '!bg-primary !text-on-primary hover:!bg-primary/90 !rounded-lg',
                today: '!font-bold !text-primary',
                weekend: 'bg-primary-fixed/40 rounded-lg'
              }}
              styles={{ caption_label: { fontWeight: 700 } }}
              labels={DAY_PICKER_LABELS}
            />
          </div>

          {/* From what time on each day. The client sees this hour and picks only the day. */}
          {selectedDateStrings.length > 0 && (
            <div className={`mt-5 pt-5 border-t border-outline-variant/10 ${readOnly ? 'opacity-50 pointer-events-none' : ''}`}>
              <div className="flex items-center gap-2 mb-2">
                <Icon name="schedule" size="md" className="text-primary" filled />
                <p className={styles.labelUpper}>
                  Από τι ώρα να φέρει το αυτοκίνητο; ({selectedDateStrings.length}{' '}
                  {selectedDateStrings.length === 1 ? 'ημέρα' : 'ημέρες'})
                </p>
              </div>
              <p className="text-xs text-secondary mb-4">
                Ο πελάτης διαλέγει μόνο την ημέρα και βλέπει την ώρα που θα ορίσεις εδώ.
                {!existingOffer && selectedDateStrings.length > 1 && ' Η πρώτη ώρα που διαλέγεις μπαίνει σε όλες τις ημέρες· μετά άλλαξε μόνο όποια θέλεις.'}
                {!workdayHours.start && !workdayHours.end && (
                  <>
                    {' '}Όρισε το ωράριό σου στις{' '}
                    <Link href={`/garage-dashboard/${garageId}/?tab=settings`} className="font-bold text-primary hover:underline">
                      Ρυθμίσεις
                    </Link>{' '}
                    για να προσαρμοστούν οι ώρες.
                  </>
                )}
              </p>

              <ArrivalHours
                dates={selectedDateStrings}
                options={hourOptions}
                value={cleanSlots}
                onChange={setAvailabilitySlots}
                disabled={readOnly}
                chosen={Boolean(existingOffer)}
              />
            </div>
          )}
        </div>

        {/* Client Proposed Dates Section — only days that can still be booked. */}
        {!readOnly && clientAvailabilityDates.some((d) => !isPastAthensDate(d)) && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <Icon name="event_note" filled size="sm" className="text-amber-700" />
              </div>
              <div>
                <p className="text-sm font-bold text-amber-900">Ο πελάτης πρότεινε νέες ημερομηνίες</p>
                <p className="text-xs text-amber-700">Οι ημερομηνίες που δήλωσες δεν τον εξυπηρετούν. Προτείνει τις παρακάτω:</p>
              </div>
            </div>
            <p className="text-xs text-amber-700 mb-2">Πάτα σε όσες ημερομηνίες σε εξυπηρετούν ώστε να διαλέξει τελικά μία ο πελάτης:</p>
            <div className="flex flex-wrap gap-2">
              {clientAvailabilityDates
                .filter((d) => !isPastAthensDate(d))
                .sort()
                .map((date) => {
                  const alreadyAdded = selectedDateStrings.includes(date)
                  const isAdding = isPending(`client-date-${date}`)

                  return (
                    <button
                      key={date}
                      type="button"
                      disabled={alreadyAdded || isAdding}
                      onClick={() => addClientDate(date)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-200 flex items-center gap-1.5 ${
                        alreadyAdded
                          ? 'bg-green-100 border border-green-300 text-green-800 cursor-default'
                          : isAdding
                            ? 'bg-amber-200 border border-amber-400 text-amber-900 cursor-wait'
                            : 'bg-amber-100 border border-amber-300 text-amber-900 hover:bg-primary/10 hover:border-primary/30 hover:text-primary cursor-pointer active:scale-95'
                      }`}
                    >
                      {isAdding ? (
                        <Spinner size="sm" className="text-amber-700" />
                      ) : (
                        <Icon
                          name={alreadyAdded ? 'check_circle' : 'add_circle'}
                          size="sm"
                          filled={alreadyAdded}
                          className={alreadyAdded ? 'text-green-600' : 'text-amber-700'}
                        />
                      )}
                      {toDate(date).toLocaleDateString('el-GR', {
                        weekday: 'long',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric'
                      })}
                      {alreadyAdded && <span className="text-xs uppercase tracking-wider">Προστέθηκε</span>}
                    </button>
                  )
                })}
            </div>
          </div>
        )}

        {/* Garage Benefits Section */}
        {garage.benefits && garage.benefits.length > 0 && (
          <div className={styles.card}>
            <div className="flex items-center gap-2 mb-2">
              <Icon name="volunteer_activism" size="md" className="text-primary" filled />
              <p className={styles.labelUpper}>Παροχές Εργασίας</p>
            </div>
            <p className="text-xs text-secondary mb-5">Δωρεάν Παροχές</p>

            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${readOnly ? 'pointer-events-none opacity-60' : ''}`}>
              {garage.benefits.map((benefit, index) => (
                <label
                  key={index}
                  className={`flex items-center gap-3 p-3 rounded-xl ${readOnly ? 'cursor-default' : 'cursor-pointer'} transition-all ${
                    selectedBenefits.includes(benefit)
                      ? 'bg-primary/5 border border-primary/20'
                      : 'bg-surface-container border border-transparent'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selectedBenefits.includes(benefit)}
                    disabled={readOnly}
                    onChange={(e) =>
                      setSelectedBenefits((prev) =>
                        e.target.checked ? [...prev, benefit] : prev.filter((b) => b !== benefit)
                      )
                    }
                  />
                  <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                    selectedBenefits.includes(benefit)
                      ? 'bg-primary border-primary'
                      : 'border-outline bg-transparent'
                  }`}>
                    {selectedBenefits.includes(benefit) && (
                      <Icon name="check" size="sm" className="text-on-primary !text-xs" />
                    )}
                  </div>
                  <span className="text-sm font-medium text-on-surface">{benefit}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Status and Actions */}
        <div className={styles.card}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <p className={styles.labelUpper}>Κατάσταση</p>
              <span className={offerStatusClass(offerState)}>
                {offerStatusLabel(offerState)}
              </span>
            </div>
          </div>

          {existingOffer && offerState === OfferStatus.PENDING && (
            <p className="mt-3 text-xs text-on-surface-variant flex items-center gap-1.5" data-testid="offer-viewed">
              <Icon
                name={existingOffer.clientViewedAt ? 'visibility' : 'visibility_off'}
                size="sm"
                className={existingOffer.clientViewedAt ? 'text-primary' : 'text-on-surface-variant/60'}
              />
              {clientViewedLabel(existingOffer.clientViewedAt) ?? 'Ο πελάτης δεν την έχει δει ακόμα'}
            </p>
          )}

          {isAccepted ? (
            <div className="mt-4 p-4 bg-green-50 border border-green-100 rounded-xl flex items-start gap-3">
              <Icon name="check_circle" filled size="md" className="text-green-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-green-900">Η προσφορά έχει γίνει αποδεκτή</p>
                <p className="text-xs text-green-700">
                  {existingOffer?.appointmentDate
                    ? `Ο πελάτης αποδέχτηκε την προσφορά σου. Ραντεβού: ${formatAppointment(existingOffer.appointmentDate, existingOffer.appointmentTime)}.`
                    : 'Ο πελάτης αποδέχτηκε την προσφορά σου. Το ραντεβού έχει προγραμματιστεί.'}
                </p>
              </div>
            </div>
          ) : readOnly ? (
            <div className="mt-4 p-4 bg-surface-container-low border border-outline-variant/10 rounded-xl flex items-start gap-3">
              <Icon name="lock" size="md" className="text-on-surface-variant flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-on-surface">
                  {serviceRequest.status === ServiceRequestStatus.CANCELLED
                    ? 'Το αίτημα ακυρώθηκε'
                    : existingOffer
                      ? 'Η προσφορά δεν είναι πλέον ενεργή'
                      : 'Το αίτημα δεν δέχεται πλέον προσφορές'}
                </p>
                <p className="text-xs text-on-surface-variant">
                  {serviceRequest.status === ServiceRequestStatus.CANCELLED
                    ? 'Η εργασία δεν θα γίνει. Δεν χρειάζεται να κάνεις κάτι.'
                    : 'Ο πελάτης έκλεισε ραντεβού με άλλο συνεργείο.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col-reverse sm:flex-row gap-3 mt-5">
              <button
                onClick={() => navigate(backHref)}
                disabled={isNavigating(backHref) || isSubmitting}
                className={`${styles.btnOutline} flex-1 justify-center`}
              >
                {isNavigating(backHref) ? <Spinner size="sm" /> : <Icon name="close" size="sm" />}
                Ακύρωση
              </button>
              <button
                onClick={() => run('submit', handleSendOffer)}
                disabled={!canSubmit}
                className={`${canSubmit || isSubmitting ? styles.btnPrimary : styles.btnDisabled} flex-1 justify-center disabled:opacity-80`}
              >
                {isSubmitting ? (
                  <>
                    <Spinner size="sm" />
                    {existingOffer ? 'Ενημέρωση…' : 'Αποστολή…'}
                  </>
                ) : (
                  <>
                    <Icon name={existingOffer ? 'sync' : 'send'} size="sm" />
                    {existingOffer ? 'Ενημέρωση Προσφοράς' : 'Αποστολή Προσφοράς'}
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
