/**
 * What an SMS's link says instead of a whole request id (`sr-<uuid>`): the
 * first 8 characters of the uuid, `/r/1a2b3c4d/`. /r/ looks them up among the
 * signed-in client's own requests only, where 8 hex characters cannot be
 * mistaken.
 */
const CODE_LENGTH = 8
const REQUEST_ID = /^sr-([0-9a-f]{8})-/i

/** An id of any other shape is kept whole: its start may not be its own. */
export function requestLinkCode(requestId: string): string {
  return REQUEST_ID.exec(requestId)?.[1] ?? requestId
}

/** What the id of the request a link means starts with, or null for a link too short to mean one. */
export function requestIdPrefix(code: string): string | null {
  if (code.length < CODE_LENGTH) return null
  return /^[0-9a-f]{8}$/i.test(code) ? `sr-${code}-` : code
}
