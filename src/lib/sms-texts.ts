import { SITE_URL } from './site-url'

export const SMS_KINDS = ['offer', 'chat_client', 'offer_reminder', 'new_request', 'chat_garage', 'no_offers'] as const
export type SmsKind = (typeof SMS_KINDS)[number]

/** How long the code at the end of an SMS's link is (src/utils/smsLinks.ts). */
export const SMS_TOKEN_LENGTH = 10

/**
 * The address an SMS ends with. In production it is on the bare domain, which
 * sends on to www with the path kept (`apexRedirect` in src/middleware.ts).
 * Staging's own address is so long that each test would cost two SMS, so there
 * it is only the path: enough to see that it is right, and to open by hand.
 */
export function smsLink(token: string, siteUrl: string = SITE_URL): string {
  const { protocol, hostname } = new URL(siteUrl)
  const origin = /(^|\.)nextservice\.gr$/.test(hostname) ? `${protocol}//${hostname.replace(/^www\./, '')}` : ''
  return `${origin}/r/${token}/`
}

/**
 * What each SMS says. One SMS, not two: a single Greek letter makes the whole
 * message Unicode, the link's Latin letters included, and then it has 70
 * characters. The link takes 36 and a space, so these have 33. The phone shows
 * «NextService» as the sender, so none of them repeats it.
 */
export function smsText(kind: SmsKind, link: string, offerCount = 1): string {
  const words: Record<SmsKind, string> = {
    offer: 'Νέα προσφορά για το αίτημά σου!',
    chat_client: 'Έχεις μήνυμα από το συνεργείο!',
    offer_reminder: offerCount === 1 ? 'Σε περιμένει μία προσφορά!' : `Σε περιμένουν ${offerCount} προσφορές!`,
    new_request: 'Νέο αίτημα πελάτη, δες το:',
    chat_garage: 'Πελάτης περιμένει απάντησή σου!',
    no_offers: 'Πελάτης περιμένει προσφορά:',
  }
  return `${words[kind]} ${link}`
}
