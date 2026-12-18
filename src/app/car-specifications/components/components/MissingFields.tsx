'use client'

import { Fragment } from 'react'
import Icon from '@/components/ui/Icon'

export interface MissingField {
  label: string
  /** Id of the element to bring into view; an input is focused too. */
  target: string
}

/**
 * What still stands between the visitor and «ΑΠΟΣΤΟΛΗ ΑΙΤΗΜΑΤΟΣ», right above
 * the button. A grey button with no reason given is where people left: in the
 * month to 2026-12-17, 9 of the 14 who had given their email, mobile and the
 * terms never sent the request, the άδεια or a photo of the damage still
 * missing. Each item takes them to its field.
 *
 * One sentence rather than a list: on the bodywork form it sits in the bar
 * fixed above the bottom nav, where every line costs the page a line.
 */
export default function MissingFields({ items }: { items: MissingField[] }) {
  if (items.length === 0) return null

  const goTo = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (el instanceof HTMLInputElement) el.focus({ preventScroll: true })
  }

  return (
    <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl bg-error-container px-3 py-2 text-sm text-on-error-container">
      <Icon name="error" size="sm" className="mt-1 shrink-0" />
      <p className="leading-relaxed">
        <span className="font-bold">Για να σταλεί, λείπει:</span>{' '}
        {items.map((item, i) => (
          <Fragment key={item.label}>
            {i > 0 && ' · '}
            <button
              type="button"
              onClick={() => goTo(item.target)}
              className="py-1 font-bold underline underline-offset-2"
            >
              {item.label}
            </button>
          </Fragment>
        ))}
      </p>
    </div>
  )
}
