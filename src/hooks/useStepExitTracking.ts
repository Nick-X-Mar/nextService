'use client'

import { useCallback, useEffect, useRef } from 'react'
import { track } from '@/lib/track'

type FormStep = 'car_details' | 'car_specs'

/**
 * Records a step of the request form that was left unfinished (`form_step_left`):
 * how long the visitor stayed, and whether they went to another page of the site
 * (`navigated`, with `to`: back to step 1 is the usual one) or the page went away
 * (`closed`: the tab was closed, or another site opened). Best effort: a phone that
 * kills a backgrounded tab sends nothing.
 *
 * Call the returned `finished()` right before moving on to the next step or after a
 * submit, so that leaving is not counted.
 */
export function useStepExitTracking(step: FormStep, category: string): () => void {
  const finishedRef = useRef(false)
  const categoryRef = useRef(category)
  useEffect(() => {
    categoryRef.current = category
  }, [category])

  useEffect(() => {
    const startedAt = Date.now()
    const ownPath = window.location.pathname
    let sent = false

    const send = (how: 'navigated' | 'closed') => {
      if (sent || finishedRef.current) return
      const path = window.location.pathname
      // Unmounted without the address changing (a remount, React's dev double run):
      // nobody left.
      if (how === 'navigated' && path === ownPath) return
      sent = true
      track('form_step_left', {
        step,
        category: categoryRef.current || '',
        seconds: Math.round((Date.now() - startedAt) / 1000),
        how,
        ...(how === 'navigated' ? { to: path.slice(0, 81) } : {}),
      })
    }

    const onPageHide = () => send('closed')
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      send('navigated')
    }
  }, [step])

  return useCallback(() => {
    finishedRef.current = true
  }, [])
}
