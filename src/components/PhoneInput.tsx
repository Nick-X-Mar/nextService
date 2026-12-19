'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { styles } from '@/styles/styles'
import { countryList, dialCodeOf, isValidPhoneNumber, splitPhoneNumber, toE164 } from '@/utils/phone'

interface CountryPhoneProps {
  id?: string
  country: string
  onCountryChange: (iso: string) => void
  /** The number as typed, without the country's code. */
  number: string
  onNumberChange: (number: string) => void
  disabled?: boolean
  required?: boolean
  /** `compact` is the admin's denser forms. */
  variant?: 'default' | 'compact'
  describedBy?: string
  invalid?: boolean
}

const VARIANTS = {
  default: {
    picker: 'bg-surface-container-highest rounded-xl px-3 font-medium text-on-surface',
    input: styles.input,
  },
  compact: {
    picker: 'border border-outline-variant/30 bg-surface-container-lowest rounded-lg px-2 text-sm text-on-surface',
    input: 'w-full px-3 py-2 rounded-lg border border-outline-variant/30 bg-surface-container-lowest text-sm text-on-surface',
  },
}

/**
 * A mobile with its own country picker. The native <select> sits invisibly
 * over a compact "🇬🇷 +30" label, so the phone's own picker opens with every
 * country's full name while the field stays narrow.
 */
export function CountryPhoneFields({
  id, country, onCountryChange, number, onNumberChange, disabled, required, variant = 'default', describedBy, invalid,
}: CountryPhoneProps) {
  const selected = countryList().find((c) => c.iso === country)
  const look = VARIANTS[variant]
  // The names and their order come from Intl, where the server and the browser
  // do not quite agree: the list is the browser's alone, once it is there.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return (
    <div className="flex gap-2">
      <div className={`relative shrink-0 ${disabled ? 'opacity-50' : ''}`}>
        <div aria-hidden="true" className={`h-full flex items-center gap-1.5 ${look.picker}`}>
          <span>{selected?.flag}</span>
          <span>+{dialCodeOf(country)}</span>
          <Icon name="expand_more" size="sm" className="text-on-surface-variant/60" />
        </div>
        <select
          aria-label="Χώρα κινητού"
          value={country}
          disabled={disabled}
          onChange={(e) => onCountryChange(e.target.value)}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        >
          {mounted ? countryList().map((c) => (
            <option key={c.iso} value={c.iso}>
              {c.flag} {c.name} (+{c.dial})
            </option>
          )) : <option value={country}>{selected?.flag} +{dialCodeOf(country)}</option>}
        </select>
      </div>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={number}
        disabled={disabled}
        required={required}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(e) => onNumberChange(e.target.value.replace(/[^\d\s+()-]/g, ''))}
        placeholder={country === 'GR' ? 'π.χ. 6912345678' : 'Αριθμός κινητού'}
        className={`min-w-0 flex-1 ${look.input} ${disabled ? 'opacity-50' : ''}`}
      />
    </div>
  )
}

/** What is wrong with a number that is no mobile of its country. */
export function PhoneError({ country, id }: { country: string; id?: string }) {
  return (
    <p id={id} className="text-xs text-error flex items-center gap-1">
      <Icon name="error" size="sm" className="text-error" />
      {country === 'GR' ? 'Το κινητό ξεκινά από 69 και έχει 10 ψηφία' : 'Μη έγκυρος αριθμός κινητού'}
    </p>
  )
}

interface PhoneInputProps {
  id?: string
  /** As stored: E.164, or an older number without its country's code, read as Greek. */
  value: string
  /** E.164 once it is a mobile; until then the code and what is typed, which no check lets through; '' when empty. */
  onChange: (value: string) => void
  disabled?: boolean
  required?: boolean
  variant?: 'default' | 'compact'
}

/** The field for every mobile: Greece (+30) unless another country is picked. */
export default function PhoneInput({ id, value, onChange, disabled, required, variant }: PhoneInputProps) {
  const ownId = useId()
  const fieldId = id ?? ownId
  const [{ iso, number }, setPhone] = useState(() => splitPhoneNumber(value))

  // The form loaded or was reset: take its number. Its echo of what was just
  // typed is not that, and would lose the spaces and the caret.
  const reported = useRef(value)
  useEffect(() => {
    if (value === reported.current) return
    reported.current = value
    setPhone(splitPhoneNumber(value))
  }, [value])

  const change = (next: { iso: string; number: string }) => {
    setPhone(next)
    const digits = next.number.replace(/\D/g, '')
    reported.current = toE164(next.iso, next.number) ?? (digits ? `+${dialCodeOf(next.iso)} ${next.number.trim()}` : '')
    onChange(reported.current)
  }

  const invalid = !!number.trim() && !isValidPhoneNumber(toE164(iso, number) ?? '')
  return (
    <div className="space-y-2">
      <CountryPhoneFields
        id={fieldId}
        country={iso}
        onCountryChange={(picked) => change({ iso: picked, number })}
        number={number}
        onNumberChange={(typed) => change({ iso, number: typed })}
        disabled={disabled}
        required={required}
        variant={variant}
        invalid={invalid}
        describedBy={invalid ? `${fieldId}-error` : undefined}
      />
      {invalid && <PhoneError country={iso} id={`${fieldId}-error`} />}
    </div>
  )
}
