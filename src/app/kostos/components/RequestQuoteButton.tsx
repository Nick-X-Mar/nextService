'use client'

import Icon from '@/components/ui/Icon'
import Spinner from '@/components/Spinner'
import { useNavigation } from '@/hooks/useNavigation'
import { startNewRequest } from '@/utils/formStorage'

interface RequestQuoteButtonProps {
  label: string
  /** The request-form category the page is about. */
  category?: string
  /** The page's car, when it has one: the form opens with it chosen. */
  brand?: string
  model?: string
}

/**
 * "Ζήτα προσφορά" on a price page. It starts a new request the way a job
 * page's «Πάρε Προσφορά» does, so nothing of an older draft comes along, and
 * hands the form what the page already knows: the job, and the car when the
 * page is a brand's or a model's.
 */
export default function RequestQuoteButton({ label, category, brand, model }: RequestQuoteButtonProps) {
  const { navigate, isNavigating } = useNavigation()

  const handleClick = () => {
    startNewRequest({
      ...(category ? { category } : {}),
      ...(brand ? { brand, model: model ?? '' } : {}),
    })
    navigate('/car-details/')
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isNavigating()}
      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-br from-primary to-primary-container px-6 py-3 text-sm font-bold text-on-primary shadow-lg shadow-primary/20 transition-all duration-200 active:scale-95 disabled:opacity-70"
    >
      {isNavigating() ? <Spinner size="sm" className="text-on-primary" /> : <Icon name="send" size="sm" />}
      {label}
    </button>
  )
}
