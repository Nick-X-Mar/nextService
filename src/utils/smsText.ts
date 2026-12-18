import { SITE_URL } from '../lib/site-url'
import { requestLinkCode } from '../lib/request-link'

/**
 * The text of the SMS a client gets when the first offer on a request arrives.
 * One SMS, not two: with www.nextservice.gr it is exactly the 70 characters
 * Greek allows, so a longer word here doubles what each one costs. The sender
 * already says NextService, and the link carries the start of the request's id.
 */
export function firstOfferSmsText(requestId: string, origin: string = SITE_URL): string {
  return `Νέα προσφορά για το αίτημά σου! ${origin}/r/${requestLinkCode(requestId)}/`
}
