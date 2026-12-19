'use client'

import { useEffect, useState, useCallback } from 'react'
import Image from 'next/image'
import { useParams, useRouter } from 'next/navigation'
import { DayPicker } from 'react-day-picker'
import { DAY_PICKER_LABELS } from '@/lib/day-picker'
import { getCategoryText } from '@/utils/categoryLabels'
import { REQUEST_STATUS_LABELS, ServiceRequestStatus } from '@/types/statuses'
import { addDays, addMonths, isWeekend, format } from 'date-fns'
import { el } from 'date-fns/locale'
import 'react-day-picker/dist/style.css'
import RequestTimeline from './components/RequestTimeline'
import { WaitingOnChip, waitingFor } from '../../components/WaitingOnBadge'
import type { RequestWaiting } from '@/types/adminRequests'
import Spinner from '@/components/Spinner'
import PhotoViewer, { type ViewerPhoto } from '@/components/PhotoViewer'
import Checkbox from '@/components/Checkbox'
import ArrivalHours from '@/components/ArrivalHours'
import RepairDurationField, { EMPTY_DURATION, durationOf } from '@/components/RepairDurationField'
import { arrivalHour, arrivalHourOptions, dayStart, fillMissingSlots, sanitizeSlots, type AvailabilitySlots } from '@/utils/availabilitySlots'
import { repairDurationLabel, type RepairDuration } from '@/utils/repairDuration'
import { isCommissionable } from '@/lib/commission-basis'
import { completionReasonLabel, type ClientConfirmation, type CompletionReason } from '@/types/reviews'
import { useConfirm } from '@/hooks/useConfirm'
import { useToast } from '@/hooks/useToast'

interface RequestDetail {
  id: string
  description: string
  category: string
  status: string
  createdAt: string
  updatedAt?: string
  estimatedCost?: number
  clientAvailabilityDates: string[]
  acceptedOfferId?: string
  appointmentDate?: string
  appointmentTime?: string | null
  appointmentPrice?: number
  cancelledAt?: string
  completedAt?: string
  completedBy?: 'garage' | 'admin'
  completionOutcome?: 'completed' | 'no_show' | 'not_done'
  waiting: RequestWaiting[]
  completionNotes?: string
  completionReason?: CompletionReason
  clientConfirmation?: ClientConfirmation
  completionPromptedAt?: string
  finalAmounts?: { gross: number; net: number; vat: number; vatRate: number }
  photoUrls: string[]
  client: {
    id: string
    firstName: string
    lastName: string
    email: string
    phoneNumber: string
    address?: string
  } | null
  vehicle: {
    brand: string
    model: string
    nickname?: string
    modelYear: string
    licensePlate: string
    vinNumber?: string
    engineNumber?: string
    color?: string
    engineCC?: string
    fuelType?: string
    licensePhotoUrl?: string
    is4x4?: boolean
    isAutomatic?: boolean
    isTurbo?: boolean
  } | null
  offers: Array<{
    id: string
    garageId: string
    garageName: string
    offerAmount: number
    benefits: string[]
    notes?: string
    clientViewedAt?: string | null
    availabilityDates: string[]
    availabilitySlots?: AvailabilitySlots
    repairDuration?: RepairDuration | null
    clientAvailabilityDates: string[]
    status: string
    createdAt: string
  }>
  threads: Array<{
    garageId: string
    garageName: string
    messages: Array<{
      id: string
      senderType: string
      senderName?: string
      message: string
      timestamp: string
      attachments: string[]
    }>
  }>
  declines: Array<{
    garageId: string
    garageName: string
    reason: string
    createdAt: string
  }>
}

interface GarageOption {
  id: string
  name: string
  benefits: string[]
  workdayStartTime: string
  workdayEndTime: string
}

const statusStyles: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  appointment: 'bg-blue-100 text-blue-700',
  'in-progress': 'bg-indigo-100 text-indigo-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
}

const offerStatusStyles: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  accepted: 'bg-green-100 text-green-700',
  rejected: 'bg-red-100 text-red-700',
}

export default function RequestDetailPage() {
  const confirm = useConfirm()
  const toast = useToast()
  const { requestId } = useParams<{ requestId: string }>()
  const router = useRouter()
  const [data, setData] = useState<RequestDetail | null>(null)
  const [loading, setLoading] = useState(true)

  // Assign modal state
  const [showAssign, setShowAssign] = useState(false)
  const [garages, setGarages] = useState<GarageOption[]>([])
  const [garagesLoading, setGaragesLoading] = useState(false)
  const [assignForm, setAssignForm] = useState({ garageId: '', price: '' })
  const [selectedDates, setSelectedDates] = useState<Date[]>([])
  const [assignHours, setAssignHours] = useState<AvailabilitySlots>({})
  const [assignBenefits, setAssignBenefits] = useState<string[]>([])
  const [assignDuration, setAssignDuration] = useState(EMPTY_DURATION)
  const [assigning, setAssigning] = useState(false)

  // Cancel state
  const [cancelling, setCancelling] = useState(false)
  const [viewing, setViewing] = useState<{ photos: ViewerPhoto[]; index: number } | null>(null)

  const fetchDetail = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/requests/${requestId}/`)
      if (res.ok) {
        setData(await res.json())
      }
    } catch { /* empty */ }
    setLoading(false)
  }, [requestId])

  useEffect(() => {
    fetchDetail()
  }, [fetchDetail])

  async function handleCancel() {
    if (!(await confirm({ title: 'Ακύρωση αιτήματος;', message: 'Σίγουρα θέλετε να ακυρώσετε αυτό το αίτημα;', confirmLabel: 'Ακύρωση αιτήματος', cancelLabel: 'Πίσω', danger: true }))) return
    setCancelling(true)
    try {
      const res = await fetch(`/api/admin/requests/${requestId}/cancel/`, { method: 'PATCH' })
      if (res.ok) {
        await fetchDetail()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Αποτυχία ακύρωσης')
      }
    } catch { toast.error('Αποτυχία ακύρωσης') }
    setCancelling(false)
  }

  async function openAssignModal() {
    setShowAssign(true)
    if (garages.length === 0) {
      setGaragesLoading(true)
      try {
        const res = await fetch('/api/admin/users/garages/?limit=100&status=active')
        if (res.ok) {
          const data = await res.json()
          setGarages(data.items || [])
        }
      } catch { /* empty */ }
      setGaragesLoading(false)
    }
  }

  const assignGarage = garages.find((g) => g.id === assignForm.garageId)
  const assignDates = selectedDates.map((d) => format(d, 'yyyy-MM-dd')).sort()
  // As on the garage's own form: a day starts with the hour the others have,
  // else with the one the shop opens at.
  const givenHours = sanitizeSlots(assignHours, assignDates)
  const distinctHours = [...new Set(Object.values(givenHours).flat())]
  const assignSlots = fillMissingSlots(
    givenHours,
    assignDates,
    distinctHours.length === 1 ? distinctHours[0] : dayStart(assignGarage?.workdayStartTime)
  )

  /** Another garage has other benefits and other hours. */
  function pickGarage(garageId: string) {
    setAssignForm((f) => ({ ...f, garageId }))
    setAssignBenefits(garages.find((g) => g.id === garageId)?.benefits ?? [])
    setAssignHours({})
  }

  async function handleAssign() {
    if (!assignForm.garageId || !assignForm.price) {
      toast.warning('Επιλέξτε συνεργείο και τιμή')
      return
    }
    const repairDuration = durationOf(assignDuration)
    if (assignDuration.amount && !repairDuration) {
      toast.warning('Η διάρκεια επισκευής είναι έως 48 ώρες ή 90 ημέρες')
      return
    }
    setAssigning(true)
    try {
      const res = await fetch(`/api/admin/requests/${requestId}/assign/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          garageId: assignForm.garageId,
          price: parseFloat(assignForm.price),
          availabilityDates: assignDates,
          availabilitySlots: assignSlots,
          benefits: assignBenefits,
          repairDuration
        })
      })
      if (res.ok) {
        setShowAssign(false)
        setAssignForm({ garageId: '', price: '' })
        setSelectedDates([])
        setAssignHours({})
        setAssignBenefits([])
        setAssignDuration(EMPTY_DURATION)
        await fetchDetail()
      } else {
        const err = await res.json()
        toast.error(err.error || 'Αποτυχία ανάθεσης')
      }
    } catch { toast.error('Αποτυχία ανάθεσης') }
    setAssigning(false)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="text-center py-20">
        <p className="text-on-surface/60">Request not found</p>
        <button onClick={() => router.back()} className="text-primary text-sm mt-2">Πίσω</button>
      </div>
    )
  }

  const canCancel = data.status !== 'cancelled' && data.status !== 'completed'
  const canAssign = data.status === 'pending'

  return (
    <div>
      <button
        onClick={() => router.back()}
        className="flex items-center gap-1 text-sm text-on-surface/60 hover:text-on-surface mb-4"
      >
        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
        Πίσω στα requests
      </button>

      {/* Header */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 p-6 mb-6">
        {/* Wraps on a phone: the date's length changes with the hour, and the two
            buttons beside it pushed the page past 360px on the longer ones. */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {/* The job's name, not its slug («allagi-ladion»). */}
            <h1 className="text-xl font-bold font-headline text-on-surface">
              {getCategoryText(data.category)}
            </h1>
            <p className="text-sm text-on-surface/60 mt-1">
              {new Date(data.createdAt).toLocaleString('el-GR')}
            </p>
            <div className="flex items-center gap-2 mt-2">
              <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium ${statusStyles[data.status] || 'bg-surface-container text-on-surface/70'}`}>
                {REQUEST_STATUS_LABELS[data.status as ServiceRequestStatus] ?? data.status}
              </span>
              {data.cancelledAt && (
                <span className="text-xs text-on-surface/60">
                  Ακυρώθηκε: {new Date(data.cancelledAt).toLocaleDateString('el-GR')}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canAssign && (
              <button
                onClick={openAssignModal}
                disabled={garagesLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                {garagesLoading
                  ? <Spinner size="sm" />
                  : <span className="material-symbols-outlined text-[18px]">assignment_ind</span>}
                Ανάθεση σε Συνεργείο
              </button>
            )}
            {canCancel && (
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-error-container text-on-error-container rounded-lg text-sm font-medium hover:bg-error-container/80 transition-colors disabled:opacity-50"
              >
                {cancelling
                  ? <Spinner size="sm" />
                  : <span className="material-symbols-outlined text-[18px]">cancel</span>}
                {cancelling ? 'Ακύρωση...' : 'Ακύρωση'}
              </button>
            )}
          </div>
        </div>

        {/* Completion — what the garage declared after the appointment. The
            quote and the declared amount are shown together because they can
            legitimately differ, and the net figure is what commission uses. */}
        {data.completedAt && (
          <div className="mt-5 p-4 rounded-lg border border-green-200 bg-green-50">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-sm font-bold text-green-900">
                {data.completionOutcome === 'no_show'
                  ? 'Ο πελάτης δεν εμφανίστηκε'
                  : data.completionOutcome === 'not_done'
                    ? 'Ήρθε, δεν έγινε η εργασία'
                    : 'Η εργασία ολοκληρώθηκε'}
              </p>
              <p className="text-xs text-green-800">
                {new Date(data.completedAt).toLocaleString('el-GR')}
                {data.completedBy ? ` · ${data.completedBy === 'admin' ? 'admin' : 'συνεργείο'}` : ''}
              </p>
            </div>

            {data.finalAmounts ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <p className="text-xs text-green-800/70">Καθαρή αξία</p>
                  <p className="text-sm font-bold text-green-900">
                    {data.finalAmounts.net.toFixed(2)}€
                  </p>
                </div>
                <div>
                  <p className="text-xs text-green-800/70">ΦΠΑ {data.finalAmounts.vatRate}%</p>
                  <p className="text-sm text-green-900">{data.finalAmounts.vat.toFixed(2)}€</p>
                </div>
                <div>
                  <p className="text-xs text-green-800/70">Σύνολο</p>
                  <p className="text-sm font-bold text-green-900">
                    {data.finalAmounts.gross.toFixed(2)}€
                  </p>
                </div>
                {data.appointmentPrice != null && (
                  <div>
                    <p className="text-xs text-green-800/70">Προσφορά</p>
                    <p className="text-sm text-green-900">
                      {data.appointmentPrice}€
                      {data.finalAmounts.gross !== data.appointmentPrice && (
                        <span className="ml-1 text-[11px] font-bold text-amber-700">
                          ({data.finalAmounts.gross > data.appointmentPrice ? '+' : ''}
                          {(data.finalAmounts.gross - data.appointmentPrice).toFixed(2)}€)
                        </span>
                      )}
                    </p>
                  </div>
                )}
              </div>
            ) : isCommissionable(data) ? (
              <p className="text-xs text-green-800">
                Δεν δηλώθηκε ποσό — η προμήθεια υπολογίζεται στην καθαρή αξία (χωρίς ΦΠΑ) της προσφοράς.
              </p>
            ) : (
              <p className="text-xs text-green-800">
                Δεν έγινε εργασία, οπότε δεν χρεώνεται προμήθεια.
              </p>
            )}

            {completionReasonLabel(data.completionReason) && (
              <p className="text-sm text-green-900 mt-3">
                <span className="font-medium">Λόγος:</span> {completionReasonLabel(data.completionReason)}
              </p>
            )}
            {data.clientConfirmation && (
              <p className="text-sm text-green-900 mt-1">
                <span className="font-medium">Ο πελάτης:</span>{' '}
                {data.clientConfirmation.status === 'confirmed' ? 'επιβεβαίωσε' : 'διαφώνησε'}
                {data.clientConfirmation.amountPaid !== undefined ? ` · πλήρωσε ${data.clientConfirmation.amountPaid}€` : ''}
                {data.clientConfirmation.note ? ` · ${data.clientConfirmation.note}` : ''}
              </p>
            )}
            {data.completionNotes && (
              <p className="text-sm text-green-900 mt-3 whitespace-pre-wrap">
                {data.completionNotes}
              </p>
            )}
          </div>
        )}

        {/* Description */}
        <div className="mt-5 p-4 bg-surface-container rounded-lg">
          <p className="text-xs text-on-surface/60 mb-1">Περιγραφή</p>
          <p className="text-sm text-on-surface whitespace-pre-wrap">{data.description || '-'}</p>
        </div>

        {/* Appointment info */}
        {data.appointmentDate && (
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-on-surface/60">Ημ/νία Ραντεβού</p>
              <p className="text-sm text-on-surface">
                {new Date(data.appointmentDate).toLocaleDateString('el-GR')}
                {data.appointmentTime ? `, ${data.appointmentTime}` : ''}
              </p>
            </div>
            {data.appointmentPrice != null && (
              <div>
                <p className="text-xs text-on-surface/60">Τιμή</p>
                <p className="text-sm text-on-surface font-medium">{data.appointmentPrice}€</p>
              </div>
            )}
          </div>
        )}

        {/* Availability dates */}
        {data.clientAvailabilityDates.length > 0 && (
          <div className="mt-4">
            <p className="text-xs text-on-surface/60 mb-1">Διαθεσιμότητα Πελάτη</p>
            <div className="flex flex-wrap gap-2">
              {data.clientAvailabilityDates.map((d) => (
                <span key={d} className="text-xs bg-surface-container-high text-on-surface/70 px-2 py-1 rounded">
                  {new Date(d).toLocaleDateString('el-GR')}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Whom to call */}
      {data.waiting.length > 0 && (
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 p-5 mb-6" data-testid="waiting-panel">
          <h2 className="text-sm font-semibold text-on-surface mb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">phone_in_talk</span>
            Τι περιμένουμε
          </h2>
          <div className="space-y-3">
            {data.waiting.map((item, i) => {
              const phone = item.on === 'client' ? data.client?.phoneNumber : item.garagePhone
              return (
                <div key={i} className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <WaitingOnChip on={item.on} />
                      {item.garageName && <span className="text-sm font-medium text-on-surface">{item.garageName}</span>}
                      {item.since && <span className="text-xs text-on-surface/60">εδώ και {waitingFor(item.since)}</span>}
                    </div>
                    <p className="text-sm text-on-surface/70 mt-1">{item.reason}</p>
                  </div>
                  {phone && (
                    <a href={`tel:${phone}`} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                      <span className="material-symbols-outlined text-[16px]">call</span>
                      {phone}
                    </a>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Client & Vehicle */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Client */}
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 p-5">
          <h2 className="text-sm font-semibold text-on-surface mb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">person</span>
            Πελάτης
          </h2>
          {data.client ? (
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-xs text-on-surface/60">Ονοματεπώνυμο</span>
                <span className="text-sm text-on-surface">{data.client.firstName} {data.client.lastName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-xs text-on-surface/60">Email</span>
                <span className="text-sm text-on-surface">{data.client.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-xs text-on-surface/60">Τηλέφωνο</span>
                <span className="text-sm text-on-surface">{data.client.phoneNumber || '-'}</span>
              </div>
              {data.client.address && (
                <div className="flex justify-between gap-4">
                  <span className="text-xs text-on-surface/60">Διεύθυνση</span>
                  <span className="text-sm text-on-surface text-right">{data.client.address}</span>
                </div>
              )}
              <button
                onClick={() => router.push(`/admin/users/${data.client!.id}/`)}
                className="text-xs text-primary hover:underline mt-1"
              >
                Προβολή προφίλ →
              </button>
            </div>
          ) : (
            <p className="text-sm text-on-surface/60">Μη διαθέσιμα στοιχεία</p>
          )}
        </div>

        {/* Vehicle */}
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 p-5">
          <h2 className="text-sm font-semibold text-on-surface mb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">directions_car</span>
            Όχημα
          </h2>
          {data.vehicle ? (
            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-xs text-on-surface/60">Μάρκα / Μοντέλο</span>
                <span className="text-sm text-on-surface">{data.vehicle.brand} {data.vehicle.model}</span>
              </div>
              {data.vehicle.nickname && (
                <div className="flex justify-between">
                  <span className="text-xs text-on-surface/60">Όνομα οχήματος</span>
                  <span className="text-sm text-on-surface">{data.vehicle.nickname}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-xs text-on-surface/60">Έτος</span>
                <span className="text-sm text-on-surface">{data.vehicle.modelYear || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-xs text-on-surface/60">Πινακίδα</span>
                <span className="text-sm text-on-surface font-mono">{data.vehicle.licensePlate || '-'}</span>
              </div>
              {data.vehicle.vinNumber && (
                <div className="flex justify-between gap-4">
                  <span className="text-xs text-on-surface/60">VIN</span>
                  <span className="text-sm text-on-surface font-mono break-all text-right">{data.vehicle.vinNumber}</span>
                </div>
              )}
              {data.vehicle.engineNumber && (
                <div className="flex justify-between gap-4">
                  <span className="text-xs text-on-surface/60">Αριθμός κινητήρα</span>
                  <span className="text-sm text-on-surface font-mono break-all text-right">{data.vehicle.engineNumber}</span>
                </div>
              )}
              {data.vehicle.color && (
                <div className="flex justify-between">
                  <span className="text-xs text-on-surface/60">Χρώμα</span>
                  <span className="text-sm text-on-surface">{data.vehicle.color}</span>
                </div>
              )}
              {data.vehicle.engineCC && (
                <div className="flex justify-between">
                  <span className="text-xs text-on-surface/60">Κυβικά</span>
                  <span className="text-sm text-on-surface">{data.vehicle.engineCC}cc</span>
                </div>
              )}
              {data.vehicle.fuelType && (
                <div className="flex justify-between">
                  <span className="text-xs text-on-surface/60">Καύσιμο</span>
                  <span className="text-sm text-on-surface">{data.vehicle.fuelType}</span>
                </div>
              )}
              <div className="flex gap-2 mt-1">
                {data.vehicle.is4x4 && <span className="text-xs bg-surface-container-high text-on-surface/60 px-2 py-0.5 rounded">4x4</span>}
                {data.vehicle.isAutomatic && <span className="text-xs bg-surface-container-high text-on-surface/60 px-2 py-0.5 rounded">Αυτόματο</span>}
                {data.vehicle.isTurbo && <span className="text-xs bg-surface-container-high text-on-surface/60 px-2 py-0.5 rounded">Turbo</span>}
              </div>
              {data.vehicle.licensePhotoUrl && (
                <button
                  type="button"
                  onClick={() => setViewing({ photos: [{ url: data.vehicle!.licensePhotoUrl!, alt: 'Άδεια κυκλοφορίας' }], index: 0 })}
                  className="inline-block text-xs text-primary hover:underline mt-1"
                >
                  Φωτογραφία άδειας →
                </button>
              )}
            </div>
          ) : (
            <p className="text-sm text-on-surface/60">Μη διαθέσιμα στοιχεία</p>
          )}
        </div>
      </div>

      {/* Photos */}
      {data.photoUrls.length > 0 && (
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 p-5 mb-6">
          <h2 className="text-sm font-semibold text-on-surface mb-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">photo_library</span>
            Φωτογραφίες ({data.photoUrls.length})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {data.photoUrls.map((url, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setViewing({ photos: data.photoUrls.map((u, j) => ({ url: u, alt: `Φωτογραφία ${j + 1}` })), index: i })}
                className="block relative h-32"
                aria-label={`Φωτογραφία ${i + 1}`}
              >
                <Image
                  src={url}
                  alt={`Photo ${i + 1}`}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  className="object-cover rounded-lg border border-outline-variant/20 hover:opacity-80 transition-opacity"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Offers */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 overflow-hidden">
        <div className="px-5 py-3 border-b border-outline-variant/20 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">local_offer</span>
            Προσφορές ({data.offers.length})
          </h2>
        </div>
        {data.offers.length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface/60">
            Δεν υπάρχουν προσφορές
          </div>
        ) : (
          <div className="divide-y divide-outline-variant/10">
            {data.offers.map((offer) => (
              <div key={offer.id} className="px-5 py-4 hover:bg-surface-container-low transition-colors">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-on-surface">{offer.garageName}</span>
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${offerStatusStyles[offer.status] || 'bg-surface-container text-on-surface/70'}`}>
                      {offer.status}
                    </span>
                    {offer.id === data.acceptedOfferId && (
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        Επιλεγμένη
                      </span>
                    )}
                  </div>
                  <span className="text-lg font-bold text-on-surface">{offer.offerAmount}€ + ΦΠΑ</span>
                </div>
                {offer.notes && (
                  <p className="text-sm text-on-surface whitespace-pre-line break-words">
                    <span className="font-medium">Σημείωση: </span>{offer.notes}
                  </p>
                )}
                {offer.clientViewedAt && (
                  <p className="text-xs text-on-surface/60">Την είδε ο πελάτης: {new Date(offer.clientViewedAt).toLocaleString('el-GR')}</p>
                )}
                {offer.benefits.length > 0 && (
                  <p className="text-sm text-on-surface/70">{offer.benefits.join(' · ')}</p>
                )}
                {offer.repairDuration && (
                  <p className="text-sm text-on-surface/70">Διάρκεια επισκευής: {repairDurationLabel(offer.repairDuration)}</p>
                )}
                {offer.availabilityDates.length > 0 && (
                  <p className="text-xs text-on-surface/60 mt-1">
                    Διαθεσιμότητα συνεργείου:{' '}
                    {offer.availabilityDates.map((date) => {
                      const hour = arrivalHour(offer.availabilitySlots, date)
                      return hour ? `${date} από ${hour}` : date
                    }).join(', ')}
                  </p>
                )}
                {offer.clientAvailabilityDates.length > 0 && (
                  <p className="text-xs text-on-surface/60 mt-1">Προτάσεις πελάτη: {offer.clientAvailabilityDates.join(', ')}</p>
                )}
                <p className="text-xs text-on-surface/60 mt-1">
                  {new Date(offer.createdAt).toLocaleString('el-GR')}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Conversations */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 overflow-hidden mt-6" data-testid="admin-threads">
        <div className="px-5 py-3 border-b border-outline-variant/20">
          <h2 className="text-sm font-semibold text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">forum</span>
            Συνομιλίες ({data.threads.length})
          </h2>
        </div>
        {data.threads.length === 0 ? (
          <p className="px-5 py-6 text-sm text-on-surface/60 text-center">Δεν έχει γραφτεί κανένα μήνυμα</p>
        ) : (
          <div className="divide-y divide-outline-variant/10">
            {data.threads.map((thread) => (
              <div key={thread.garageId || 'legacy'} className="px-5 py-4">
                <p className="text-sm font-medium text-on-surface mb-3">
                  {thread.garageName}
                  <span className="text-xs font-normal text-on-surface/60"> · {thread.messages.length} μηνύματα</span>
                </p>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {thread.messages.map((message) => {
                    const fromGarage = message.senderType === 'garage'
                    return (
                      <div key={message.id} className={`flex ${fromGarage ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-xl px-3 py-2 ${fromGarage ? 'bg-primary-fixed' : 'bg-surface-container'}`}>
                          <p className="text-xs text-on-surface/60 mb-0.5">
                            {fromGarage ? 'Συνεργείο' : 'Πελάτης'} · {new Date(message.timestamp).toLocaleString('el-GR')}
                          </p>
                          {message.message && (
                            <p className="text-sm text-on-surface whitespace-pre-wrap break-words">{message.message}</p>
                          )}
                          {message.attachments.map((url, i) => (
                            <button
                              key={url}
                              type="button"
                              onClick={() => setViewing({ photos: message.attachments.map((u, j) => ({ url: u, alt: `Συνημμένο ${j + 1}` })), index: i })}
                              className="block text-xs text-primary hover:underline mt-1"
                            >
                              Συνημμένο {i + 1} →
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Garages that passed on the request */}
      {data.declines.length > 0 && (
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/20 overflow-hidden mt-6" data-testid="admin-declines">
          <div className="px-5 py-3 border-b border-outline-variant/20">
            <h2 className="text-sm font-semibold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">block</span>
              Απορρίψεις ({data.declines.length})
            </h2>
          </div>
          <div className="divide-y divide-outline-variant/10">
            {data.declines.map((decline) => (
              <div key={decline.garageId} className="px-5 py-3">
                <p className="text-sm font-medium text-on-surface">{decline.garageName}</p>
                <p className="text-sm text-on-surface/70">{decline.reason}</p>
                <p className="text-xs text-on-surface/60 mt-1">{new Date(decline.createdAt).toLocaleString('el-GR')}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline */}
      <RequestTimeline requestId={requestId} />

      {/* Assign Modal */}
      {showAssign && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setShowAssign(false)}>
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/20 w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold font-headline text-on-surface mb-4">Ανάθεση σε Συνεργείο</h2>

            <div className="space-y-4">
              {/* Garage select */}
              <div>
                <label className="text-xs text-on-surface/60 block mb-1">Συνεργείο</label>
                {garagesLoading ? (
                  <div className="h-10 bg-surface-container rounded-lg animate-pulse" />
                ) : (
                  <select
                    value={assignForm.garageId}
                    onChange={(e) => pickGarage(e.target.value)}
                    aria-label="Συνεργείο"
                    className="w-full h-10 px-3 bg-surface-container rounded-lg border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="">Επιλέξτε συνεργείο...</option>
                    {garages.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Price */}
              <div>
                <label className="text-xs text-on-surface/60 block mb-1">Τιμή (€)</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={assignForm.price}
                  onChange={(e) => setAssignForm((f) => ({ ...f, price: e.target.value }))}
                  placeholder="π.χ. 150"
                  className="w-full h-10 px-3 bg-surface-container rounded-lg border border-outline-variant/30 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              {/* Benefits */}
              {assignGarage && (
                <div>
                  <p className="text-xs text-on-surface/60 mb-2">Παροχές που θα δει ο πελάτης</p>
                  {assignGarage.benefits.length > 0 ? (
                    <div className="space-y-2">
                      {assignGarage.benefits.map((benefit) => (
                        <Checkbox
                          key={benefit}
                          label={benefit}
                          checked={assignBenefits.includes(benefit)}
                          onChange={(checked) =>
                            setAssignBenefits((prev) => (checked ? [...prev, benefit] : prev.filter((b) => b !== benefit)))
                          }
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-on-surface/70">Το συνεργείο δεν έχει δηλώσει παροχές.</p>
                  )}
                </div>
              )}

              {/* Repair duration */}
              <div>
                <label htmlFor="assign-duration" className="text-xs text-on-surface/60 block mb-1">Διάρκεια επισκευής, περίπου (προαιρετικό)</label>
                <RepairDurationField id="assign-duration" value={assignDuration} onChange={setAssignDuration} />
              </div>

              {/* Availability dates */}
              <div>
                <label className="text-xs text-on-surface/60 block mb-1">Διαθέσιμες ημ/νίες (έως 2 μήνες, Σαββατοκύριακα με απαλό χρώμα)</label>
                <div className="flex justify-center mt-2">
                  <DayPicker
                    mode="multiple"
                    selected={selectedDates}
                    onSelect={(dates) => setSelectedDates(dates || [])}
                    locale={el}
                    disabled={[
                      { before: addDays(new Date(), 1) },
                      { after: addMonths(new Date(), 2) }
                    ]}
                    modifiers={{ weekend: isWeekend }}
                    fromDate={addDays(new Date(), 1)}
                    toDate={addMonths(new Date(), 2)}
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
                {assignDates.length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs text-on-surface/60 mb-2">Από τι ώρα φέρνει ο πελάτης το αυτοκίνητο</p>
                    <ArrivalHours
                      dates={assignDates}
                      options={arrivalHourOptions(assignGarage?.workdayStartTime, assignGarage?.workdayEndTime)}
                      value={assignSlots}
                      onChange={setAssignHours}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowAssign(false)}
                className="px-4 py-2 text-sm text-on-surface/70 hover:text-on-surface transition-colors"
              >
                Ακύρωση
              </button>
              <button
                onClick={handleAssign}
                disabled={assigning || !assignForm.garageId || !assignForm.price}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                {assigning && <Spinner size="sm" />}
                {assigning ? 'Ανάθεση...' : 'Ανάθεση & Ειδοποίηση'}
              </button>
            </div>
          </div>
        </div>
      )}
      {viewing && (
        <PhotoViewer photos={viewing.photos} startIndex={viewing.index} onClose={() => setViewing(null)} />
      )}
    </div>
  )
}
