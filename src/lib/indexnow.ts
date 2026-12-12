/**
 * IndexNow: tells Bing that pages were added, changed or removed, so it crawls
 * them now instead of on its next pass. Bing shares every submission with the
 * other engines of the protocol (Yandex, Seznam, Naver, Yep); Google is not one
 * of them and still reads the sitemap.
 *
 * The key is public by design: the engines fetch it from
 * https://www.nextservice.gr/<key>.txt (`public/`) to check that whoever
 * submits a URL also controls the site. A new key means a new file there.
 *
 * Submit only what changed. Sending the whole site on every deploy is what the
 * engines ask people not to do, and repeated submissions of unchanged pages
 * lower how much they trust ours.
 */
import { STAGE, SITE_URL } from './site-url'

export const INDEXNOW_KEY = '7856a6f2a60301ee79dd6e5558b07a90'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
// The protocol's limit per request.
const MAX_URLS = 10_000

export interface IndexNowResult {
  status: number
  /** What the status means, as the protocol defines it. */
  meaning: string
}

const MEANINGS: Record<number, string> = {
  200: 'OK, received',
  202: 'Accepted, the key is still being checked',
  400: 'Bad request',
  403: 'Key not valid (the key file is missing or does not match)',
  422: 'URLs not on this host, or the key does not match the schema',
  429: 'Too many requests',
}

/**
 * Sends absolute URLs, all on one host, to IndexNow. Throws on a network
 * failure; a refusal comes back as its status.
 */
export async function submitToIndexNow(urls: string[]): Promise<IndexNowResult> {
  if (urls.length === 0) throw new Error('No URLs to submit')
  if (urls.length > MAX_URLS) throw new Error(`At most ${MAX_URLS} URLs per request, got ${urls.length}`)
  const origin = new URL(urls[0]).origin
  const foreign = urls.find((u) => new URL(u).origin !== origin)
  if (foreign) throw new Error(`All URLs must be on ${origin}: ${foreign}`)

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: new URL(origin).host,
      key: INDEXNOW_KEY,
      keyLocation: `${origin}/${INDEXNOW_KEY}.txt`,
      urlList: urls,
    }),
    signal: AbortSignal.timeout(5000),
  })
  return { status: res.status, meaning: MEANINGS[res.status] ?? res.statusText }
}

/**
 * For route handlers, after content that a public page shows was written:
 * production only (staging is not indexed), never throws, and is awaited like
 * every other side effect.
 */
export async function notifyIndexNow(paths: string[]): Promise<void> {
  if (STAGE !== 'production' || paths.length === 0) return
  const urls = [...new Set(paths)].map((p) => `${SITE_URL}${p}`)
  try {
    const result = await submitToIndexNow(urls)
    if (result.status >= 300) console.warn('IndexNow refused the submission', { status: result.status, meaning: result.meaning, urls })
  } catch (error) {
    console.warn('IndexNow submission failed', { error, urls })
  }
}
