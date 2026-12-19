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
 *
 * Staging's own address is so long that each test would cost two, so there the
 * link is only its path (`/r/1a2b3c4d/`): enough to see that it is the right
 * one, and to open it by hand after the address.
 */
export function firstOfferSmsText(requestId: string, siteUrl: string = SITE_URL): string {
  const { protocol, hostname } = new URL(siteUrl)
  const origin = /(^|\.)nextservice\.gr$/.test(hostname) ? `${protocol}//${hostname.replace(/^www\./, '')}` : ''
  return `Νέα προσφορά για το αίτημά σου! ${origin}/r/${requestLinkCode(requestId)}/`
}
