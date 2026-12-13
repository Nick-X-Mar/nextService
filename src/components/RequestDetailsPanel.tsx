'use client'

import { useState } from 'react'
import Image from 'next/image'
import { SegmentedControl } from './index'
import { styles } from '../styles/styles'
import { ServiceRequestStatus } from '../types/statuses'
import type { ServiceRequest } from '../types/requests'
import Icon from '@/components/ui/Icon'
import PhotoViewer, { type ViewerPhoto } from '@/components/PhotoViewer'
import { getFuelTypeText } from '@/components/ServiceVehicleCard'
import { REQUEST_CATEGORIES, getCategoryText } from '@/utils/categoryLabels'

interface RequestDetailsPanelProps {
  request: ServiceRequest
  onUpdate?: (updatedRequest: Partial<ServiceRequest>) => void
  allowEdit?: boolean
}

export default function RequestDetailsPanel({ request, onUpdate, allowEdit = true }: RequestDetailsPanelProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  // Make, model and year show; the other specs open on request.
  const [showAllSpecs, setShowAllSpecs] = useState(false)
  const [viewing, setViewing] = useState<{ photos: ViewerPhoto[]; index: number } | null>(null)
  const photos: ViewerPhoto[] = (request.photoUrls || []).map((url, i) => ({ url, alt: `Φωτογραφία ${i + 1}` }))
  // Only a presigned https URL is renderable, as in LicensePhotoCard: a raw S3
  // key makes next/image throw and takes the whole chat down with it.
  const licensePhotoUrl = request.vehicle?.licensePhotoUrl?.startsWith('https://')
    ? request.vehicle.licensePhotoUrl
    : null
  const [editData, setEditData] = useState({
    description: request.description,
    category: request.category,
    brand: request.vehicle?.brand || '',
    model: request.vehicle?.model || '',
    modelYear: request.vehicle?.modelYear || '',
    licensePlate: request.vehicle?.licensePlate || '',
    engineCC: request.vehicle?.engineCC || '',
    engineNumber: request.vehicle?.engineNumber || '',
    fuelType: request.vehicle?.fuelType || 'petrol' as 'petrol' | 'diesel',
    vinNumber: request.vehicle?.vinNumber || '',
    is4x4: request.vehicle?.is4x4 || false,
    isAutomatic: request.vehicle?.isAutomatic || false
  })

  const getStatusText = (status: ServiceRequestStatus) => {
    switch (status) {
      case ServiceRequestStatus.PENDING:
        return 'Εκκρεμεί'
      case ServiceRequestStatus.IN_PROGRESS:
        return 'Σε Εξέλιξη'
      case ServiceRequestStatus.COMPLETED:
        return 'Ολοκληρώθηκε'
      case ServiceRequestStatus.CANCELLED:
        return 'Ακυρώθηκε'
      case ServiceRequestStatus.APPOINTMENT:
        return 'Ραντεβού'
      default:
        return status
    }
  }

  const getStatusStyle = (status: ServiceRequestStatus) => {
    switch (status) {
      case ServiceRequestStatus.PENDING:
        return styles.statusPending
      case ServiceRequestStatus.IN_PROGRESS:
        return styles.statusInProgress
      case ServiceRequestStatus.COMPLETED:
        return styles.statusCompleted
      case ServiceRequestStatus.CANCELLED:
        return styles.statusCancelled
      case ServiceRequestStatus.APPOINTMENT:
        return styles.statusAppointment
      default:
        return 'text-[0.65rem] font-black uppercase tracking-[0.1em] text-secondary bg-surface-container px-2 py-1 rounded-sm'
    }
  }

  const handleSave = () => {
    if (onUpdate) {
      const updatedRequest = {
        description: editData.description,
        category: editData.category,
        vehicle: {
          brand: editData.brand,
          model: editData.model,
          modelYear: editData.modelYear,
          licensePlate: editData.licensePlate,
          engineCC: editData.engineCC,
          engineNumber: editData.engineNumber,
          fuelType: editData.fuelType,
          vinNumber: editData.vinNumber,
          is4x4: editData.is4x4,
          isAutomatic: editData.isAutomatic
        }
      }
      onUpdate(updatedRequest)
    }
    setIsEditing(false)
  }

  const handleCancel = () => {
    setEditData({
      description: request.description,
      category: request.category,
      brand: request.vehicle?.brand || '',
      model: request.vehicle?.model || '',
      modelYear: request.vehicle?.modelYear || '',
      licensePlate: request.vehicle?.licensePlate || '',
      engineCC: request.vehicle?.engineCC || '',
      engineNumber: request.vehicle?.engineNumber || '',
      fuelType: request.vehicle?.fuelType || 'petrol' as 'petrol' | 'diesel',
      vinNumber: request.vehicle?.vinNumber || '',
      is4x4: request.vehicle?.is4x4 || false,
      isAutomatic: request.vehicle?.isAutomatic || false
    })
    setIsEditing(false)
  }

  return (
    <div className="bg-surface-container-lowest rounded-xl shadow-[0_4px_24px_rgba(27,28,28,0.04)] border border-outline-variant/10 overflow-hidden">
      {/* Header - Always visible */}
      {/* Same rule as every other card in the app: the row opens it, the arrow closes it. */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        className="flex items-center justify-between px-5 py-3.5 cursor-pointer hover:bg-surface-container-low transition-colors"
        onClick={() => { if (!isExpanded) setIsExpanded(true) }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            setIsExpanded(!isExpanded)
          }
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Icon name="assignment" size="sm" className="text-primary flex-shrink-0" filled />
          <p className={`${styles.labelUpper} flex-shrink-0`}>Λεπτομέρειες</p>
          <span className={getStatusStyle(request.status)}>
            {getStatusText(request.status)}
          </span>
          {/* Quick summary when collapsed */}
          {!isExpanded && request.vehicle && (
            <span className="text-xs text-secondary truncate hidden sm:inline">
              {request.vehicle.brand} {request.vehicle.model} ({request.vehicle.modelYear})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {allowEdit && isExpanded && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                setIsEditing(!isEditing)
              }}
              aria-label="Επεξεργασία στοιχείων αιτήματος"
              className="w-11 h-11 -my-2 rounded-full hover:bg-surface-container flex items-center justify-center transition-colors"
            >
              <Icon name="edit" size="sm" className="text-on-surface-variant" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setIsExpanded(!isExpanded)
            }}
            aria-label="Λεπτομέρειες αιτήματος"
            aria-expanded={isExpanded}
            className="w-11 h-11 -my-2 -mr-1.5 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors active:scale-95"
          >
            <Icon name={isExpanded ? 'expand_less' : 'expand_more'} size="md" />
          </button>
        </div>
      </div>

      {/* Collapsible Content */}
      {isExpanded && (
        <div className="px-5 pb-5 border-t border-outline-variant/10">
          <div className="pt-4 space-y-4">

        {/* What the client photographed: the damage for a bodywork job, the
            άδεια for the numbers on it. First and on one row, so it is in view
            as soon as the panel opens, even on a phone, where the panel gets
            less than half the screen. */}
        {(photos.length > 0 || licensePhotoUrl) && (
          <div>
            <label className={styles.label}>
              {photos.length > 0 ? `Φωτογραφίες (${photos.length})` : 'Άδεια Κυκλοφορίας'}
            </label>
            <div className="flex gap-2 mt-2 overflow-x-auto no-scrollbar">
              {photos.map((photo, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setViewing({ photos, index })}
                  className="relative flex-shrink-0 w-20 h-20 sm:w-24 sm:h-24 bg-surface-container rounded-lg overflow-hidden hover:opacity-90 transition-opacity active:scale-95"
                  aria-label={`Άνοιγμα φωτογραφίας ${index + 1}`}
                >
                  <Image src={photo.url} alt={photo.alt} fill sizes="96px" className="object-cover" />
                </button>
              ))}
              {licensePhotoUrl && (
                <button
                  type="button"
                  onClick={() => setViewing({ photos: [{ url: licensePhotoUrl, alt: 'Άδεια κυκλοφορίας' }], index: 0 })}
                  className="relative flex-shrink-0 w-28 h-20 sm:w-36 sm:h-24 bg-surface-container rounded-lg overflow-hidden hover:opacity-90 transition-opacity active:scale-95"
                  aria-label="Άνοιγμα άδειας κυκλοφορίας"
                >
                  <Image src={licensePhotoUrl} alt="Άδεια κυκλοφορίας" fill sizes="144px" className="object-contain" />
                  {photos.length > 0 && (
                    <span className="absolute inset-x-0 bottom-0 bg-on-surface/60 text-surface text-[10px] font-bold uppercase tracking-[0.1em] text-center py-0.5">
                      Άδεια
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Request Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Category */}
          <div>
            <label className={styles.label}>Κατηγορία</label>
            {isEditing && allowEdit ? (
              <select
                value={editData.category}
                onChange={(e) => setEditData({ ...editData, category: e.target.value })}
                className={`${styles.select} mt-1`}
              >
                {/* An older request's category (e.g. `fanopeia`) stays selectable
                    rather than silently showing as the first option. */}
                {editData.category && !REQUEST_CATEGORIES.includes(editData.category) && (
                  <option value={editData.category}>{getCategoryText(editData.category)}</option>
                )}
                {REQUEST_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{getCategoryText(c)}</option>
                ))}
              </select>
            ) : (
              <p className="text-sm font-medium text-on-surface mt-1">{getCategoryText(request.category)}</p>
            )}
          </div>
        </div>

        {/* Description */}
        <div>
          <label className={styles.label}>Περιγραφή</label>
          {isEditing && allowEdit ? (
            <textarea
              value={editData.description}
              onChange={(e) => setEditData({ ...editData, description: e.target.value })}
              className={`${styles.textarea} mt-1`}
              rows={3}
            />
          ) : (
            <p className="text-sm font-medium text-on-surface mt-1">{request.description}</p>
          )}
        </div>

        {/* Vehicle Details */}
        {request.vehicle && (
          <div className="border-t border-outline-variant/10 pt-4">
            <div className="flex items-center gap-2 mb-3">
              <Icon name="directions_car" size="sm" className="text-primary" filled />
              <p className={styles.labelUpper}>Στοιχεία Οχήματος</p>
            </div>

            {/* Make, model and year say which car it is; the rest opens on
                request, so the panel stays short enough for the photos above
                and the chat below. */}
            <div className={isEditing ? 'grid grid-cols-1 md:grid-cols-3 gap-4' : 'grid grid-cols-3 gap-4'}>
              {/* Brand */}
              <div>
                <label className={styles.label}>Μάρκα</label>
                {isEditing && allowEdit ? (
                  <input
                    type="text"
                    value={editData.brand}
                    onChange={(e) => setEditData({ ...editData, brand: e.target.value })}
                    className={`${styles.input} mt-1`}
                  />
                ) : (
                  <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.brand}</p>
                )}
              </div>

              {/* Model */}
              <div>
                <label className={styles.label}>Μοντέλο</label>
                {isEditing && allowEdit ? (
                  <input
                    type="text"
                    value={editData.model}
                    onChange={(e) => setEditData({ ...editData, model: e.target.value })}
                    className={`${styles.input} mt-1`}
                  />
                ) : (
                  <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.model}</p>
                )}
              </div>

              {/* Model Year */}
              <div>
                <label className={styles.label}>Έτος</label>
                {isEditing && allowEdit ? (
                  <input
                    type="text"
                    value={editData.modelYear}
                    onChange={(e) => setEditData({ ...editData, modelYear: e.target.value })}
                    className={`${styles.input} mt-1`}
                    maxLength={4}
                  />
                ) : (
                  <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.modelYear}</p>
                )}
              </div>
            </div>

            {!isEditing && (
              <button
                type="button"
                onClick={() => setShowAllSpecs(!showAllSpecs)}
                aria-expanded={showAllSpecs}
                className="mt-3 flex items-center gap-1 text-xs font-bold text-primary hover:underline"
              >
                {showAllSpecs ? 'Λιγότερα στοιχεία' : 'Όλα τα στοιχεία οχήματος'}
                <Icon name={showAllSpecs ? 'expand_less' : 'expand_more'} size="sm" />
              </button>
            )}

            {(showAllSpecs || isEditing) && (
              <div className="mt-4">
                {/* License Plate. The plate is winner-only: a garage that has not won
                    the job is not sent it, so read-only rows without a value are left
                    out rather than shown empty. */}
                {((isEditing && allowEdit) || request.vehicle.licensePlate) && (
                  <div className="mb-4">
                    <label className={styles.label}>Αριθμός Κυκλοφορίας</label>
                    {isEditing && allowEdit ? (
                      <input
                        type="text"
                        value={editData.licensePlate}
                        onChange={(e) => setEditData({ ...editData, licensePlate: e.target.value })}
                        className={`${styles.input} mt-1`}
                      />
                    ) : (
                      <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.licensePlate}</p>
                    )}
                  </div>
                )}

                {/* Technical Specifications */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                  {/* Engine CC */}
                  <div>
                    <label className={styles.label}>CC</label>
                    {isEditing && allowEdit ? (
                      <input
                        type="text"
                        value={editData.engineCC}
                        onChange={(e) => setEditData({ ...editData, engineCC: e.target.value })}
                        className={`${styles.input} mt-1`}
                        maxLength={4}
                      />
                    ) : (
                      <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.engineCC}</p>
                    )}
                  </div>

                  {/* Engine Number */}
                  {((isEditing && allowEdit) || request.vehicle.engineNumber) && (
                    <div>
                      <label className={styles.label}>Αριθμός Κινητήρα</label>
                      {isEditing && allowEdit ? (
                        <input
                          type="text"
                          value={editData.engineNumber}
                          onChange={(e) => setEditData({ ...editData, engineNumber: e.target.value })}
                          className={`${styles.input} mt-1`}
                        />
                      ) : (
                        <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.engineNumber}</p>
                      )}
                    </div>
                  )}

                  {/* VIN Number */}
                  {((isEditing && allowEdit) || request.vehicle.vinNumber) && (
                    <div>
                      <label className={styles.label}>Αριθμός Πλαισίου</label>
                      {isEditing && allowEdit ? (
                        <input
                          type="text"
                          value={editData.vinNumber}
                          onChange={(e) => setEditData({ ...editData, vinNumber: e.target.value })}
                          className={`${styles.input} mt-1`}
                        />
                      ) : (
                        <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.vinNumber}</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Fuel Type and Transmission */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Fuel Type */}
                  <div>
                    <label className={styles.label}>Καύσιμο</label>
                    {isEditing && allowEdit ? (
                      <SegmentedControl
                        options={[
                          { value: 'petrol', label: 'Βενζίνη' },
                          { value: 'diesel', label: 'Πετρέλαιο' }
                        ]}
                        value={editData.fuelType}
                        onChange={(value) => setEditData({ ...editData, fuelType: value as 'petrol' | 'diesel' })}
                        variant="orange"
                        size="md"
                      />
                    ) : (
                      <p className="text-sm font-medium text-on-surface mt-1">
                        {getFuelTypeText(request.vehicle.fuelType)}
                      </p>
                    )}
                  </div>

                  {/* Transmission */}
                  <div>
                    <label className={styles.label}>Μετάδοση</label>
                    {isEditing && allowEdit ? (
                      <SegmentedControl
                        options={[
                          { value: 'manual', label: 'Χειροκίνητο' },
                          { value: 'automatic', label: 'Αυτόματο' }
                        ]}
                        value={editData.isAutomatic ? 'automatic' : 'manual'}
                        onChange={(value) => setEditData({ ...editData, isAutomatic: value === 'automatic' })}
                        variant="orange"
                        size="md"
                      />
                    ) : (
                      <p className="text-sm font-medium text-on-surface mt-1">
                        {request.vehicle.isAutomatic ? 'Αυτόματο' : 'Χειροκίνητο'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Drive Type */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                  <div>
                    <label className={styles.label}>Κίνηση</label>
                    {isEditing && allowEdit ? (
                      <SegmentedControl
                        options={[
                          { value: '2wd', label: '2WD' },
                          { value: '4x4', label: '4x4' }
                        ]}
                        value={editData.is4x4 ? '4x4' : '2wd'}
                        onChange={(value) => setEditData({ ...editData, is4x4: value === '4x4' })}
                        variant="orange"
                        size="md"
                      />
                    ) : (
                      <p className="text-sm font-medium text-on-surface mt-1">
                        {request.vehicle.is4x4 ? '4x4' : '2WD'}
                      </p>
                    )}
                  </div>

                  {!isEditing && (
                    <div>
                      <label className={styles.label}>Turbo</label>
                      <p className="text-sm font-medium text-on-surface mt-1">
                        {request.vehicle.isTurbo ? 'Ναι' : 'Όχι'}
                      </p>
                    </div>
                  )}
                </div>

                {/* Colour and the car's name, when the client gave them. */}
                {!isEditing && (request.vehicle.color || request.vehicle.nickname) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                    {request.vehicle.color && (
                      <div>
                        <label className={styles.label}>Χρώμα</label>
                        <p className="text-sm font-medium text-on-surface mt-1">{request.vehicle.color}</p>
                      </div>
                    )}
                    {request.vehicle.nickname && (
                      <div>
                        <label className={styles.label}>Όνομα Οχήματος</label>
                        <p className="text-sm font-medium text-on-surface mt-1 break-words">{request.vehicle.nickname}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {viewing && (
          <PhotoViewer photos={viewing.photos} startIndex={viewing.index} onClose={() => setViewing(null)} />
        )}

        {/* Edit Actions */}
        {isEditing && allowEdit && (
          <div className="flex gap-2 pt-4 border-t border-outline-variant/10">
            <button
              onClick={handleSave}
              className={styles.btnPrimary}
            >
              <Icon name="check" size="sm" />
              Αποθήκευση
            </button>
            <button
              onClick={handleCancel}
              className={styles.btnOutline}
            >
              <Icon name="close" size="sm" />
              Ακύρωση
            </button>
          </div>
        )}
          </div>
        </div>
      )}
    </div>
  )
}
