import { SITE_URL } from '../lib/site-url'
import { requestLinkCode } from '../lib/request-link'

/**
 * The text of the SMS a client gets when the first offer on a request arrives.
 *
 * One SMS, not two. A single Greek letter makes the whole message Unicode, the
 * link's Latin letters included: 70 characters in all. This is 66 in
 * production, always, since the code at the end is always 8 characters; keep
 * the few to spare. Hence the bare domain, which sends on to www with the path
 * kept (`apexRedirect` in src/middleware.ts), and no «NextService», which the
 * phone already shows as the sender.
 */
export function firstOfferSmsText(requestId: string, siteUrl: string = SITE_URL): string {
  const origin = siteUrl.replace('://www.', '://')
  return `Νέα προσφορά για το αίτημά σου! ${origin}/r/${requestLinkCode(requestId)}/`
}
