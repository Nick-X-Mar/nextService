'use client'

import { useState } from 'react'
import Modal from '@/components/Modal'
import Icon from '@/components/ui/Icon'
import Spinner from '@/components/Spinner'
import { useNavigation } from '@/hooks/useNavigation'
import { startNewRequest } from '@/utils/formStorage'
import { SERVICE_CATEGORIES as categories } from '@/utils/categoryLabels'

interface ServiceCategoryModalProps {
  isOpen: boolean
  onClose: () => void
  /** Optional extra form data to save alongside the category (e.g. pre-filled vehicle data) */
  extraFormData?: Record<string, unknown>
  /**
   * Pick a category for the draft already in progress instead of starting a new
   * request: the modal neither touches form storage nor navigates, it just hands the
   * choice back. Used on /car-details itself.
   */
  onSelect?: (category: string) => void
}

export default function ServiceCategoryModal({ isOpen, onClose, extraFormData, onSelect }: ServiceCategoryModalProps) {
  const { navigate, isNavigating } = useNavigation()
  const [search, setSearch] = useState('')
  const [pendingCategory, setPendingCategory] = useState('')

  const filtered = search
    ? categories.filter(c => c.label.toLowerCase().includes(search.toLowerCase()))
    : categories

  const selectCategory = (value: string) => {
    if (onSelect) {
      onSelect(value)
      return
    }
    if (pendingCategory) return
    setPendingCategory(value)
    // A new request: the previous draft's description, VIN and saved-vehicle link
    // must not ride along into this one.
    startNewRequest({ ...extraFormData, category: value })
    // No onClose() here on purpose: the modal stays up, spinner running, until
    // /car-details is ready and the navigation unmounts it. Closing first would
    // drop the spinner and leave the user on an unchanged page with no feedback.
    navigate('/car-details/')
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Τι χρειάζεται το αυτοκίνητό σου;"
      size="sm"
      closeOnBackdropClick
    >
      {/* Search */}
      <div className="relative mb-4">
        <Icon name="search" size="sm" className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant/50" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Αναζήτηση..."
          aria-label="Αναζήτηση εργασίας"
          className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-container border border-outline-variant/20 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:ring-2 focus:ring-primary/30"
          autoFocus
        />
      </div>

      {/* Category list */}
      <div className="space-y-1">
        {filtered.map(cat => (
          <button
            key={cat.value}
            onClick={() => selectCategory(cat.value)}
            disabled={isNavigating('/car-details/')}
            className="w-full flex items-center justify-between p-3 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors disabled:opacity-60"
          >
            <div className="flex items-center gap-3">
              <Icon name={cat.icon} size="sm" className="text-on-surface-variant/60" />
              {/* text-left: a button centres its text, so a label that wrapped
                  (Τοποθέτηση αισθητήρων…) sat centred among left-aligned ones. */}
              <span className="text-sm font-bold text-on-surface text-left">{cat.label}</span>
            </div>
            {pendingCategory === cat.value
              ? <Spinner size="sm" className="text-primary" />
              : <Icon name="arrow_forward" size="sm" className="text-on-surface-variant/30" />}
          </button>
        ))}
        {filtered.length === 0 && (
          <p className="text-sm text-secondary text-center py-4">Δεν βρέθηκαν αποτελέσματα</p>
        )}
      </div>
    </Modal>
  )
}
