/**
 * Amplify freezes the SSR function the moment a response is sent. Work still in
 * flight — a background ISR regeneration, above all — resumes when the function
 * next thaws, often minutes later, and its AWS call fails in one of three ways:
 *
 *  - "Signature expired": the request was signed before the freeze. The SDK
 *    only retries signature errors it can put down to clock skew, and here the
 *    clocks agree, so it gives up.
 *  - "The security token included in the request is expired"
 *    (ExpiredTokenException): the same, when the freeze also outlasted the
 *    compute role's temporary credentials the request was signed with. AWS
 *    checks the token before the signature, and the SDK does not retry it.
 *  - "socket hang up" / EPIPE / ECONNRESET: AWS closed the kept-alive
 *    connections while the function was frozen. The SDK does retry these, but
 *    at once, onto the next dead socket in the pool, until it runs out of
 *    attempts.
 *
 * Either way the call is sent once more from the build step, so it is signed
 * afresh and goes through the SDK's own retries again: with credentials fetched
 * anew for an expired token (the client's cache would hand back the old ones
 * if they carry no expiry), after a short pause for a dead connection, which
 * lets Node drop the sockets that closed meanwhile. A refused signature or
 * token means the call never ran; a dropped connection is what the SDK already
 * retries, writes included.
 */

const EXPIRED = new Set(['RequestExpired', 'RequestTimeTooSkewed'])
// DynamoDB, CloudWatch Logs and STS say ExpiredTokenException; S3 and SES say ExpiredToken.
const EXPIRED_TOKEN = new Set(['ExpiredTokenException', 'ExpiredToken'])
const CONNECTION = /socket hang up|EPIPE|ECONNRESET/
const CONNECTION_PAUSE_MS = 250

function isExpiredSignature(err: Error): boolean {
  if (EXPIRED.has(err.name)) return true
  return err.name === 'InvalidSignatureException' && /expired/i.test(err.message)
}

function isDroppedConnection(err: Error): boolean {
  const code = (err as { code?: unknown }).code
  return CONNECTION.test(err.message) || (typeof code === 'string' && CONNECTION.test(code))
}

type Next = (args: unknown) => Promise<unknown>

interface RetriableClient {
  middlewareStack: {
    add(middleware: (next: Next) => Next, options: { step: 'build'; name: string }): void
  }
  /** The client's memoized credential provider, once the SDK has resolved its config. */
  config: { credentials?: (options?: { forceRefresh?: boolean }) => Promise<unknown> }
}

/** Adds the one retry to an AWS SDK client. Returns the client. */
export function retryAfterFreeze<T>(client: T): T {
  const sdkClient = client as unknown as RetriableClient
  sdkClient.middlewareStack.add(
    (next) => async (args) => {
      try {
        return await next(args)
      } catch (err) {
        if (!(err instanceof Error)) throw err
        if (isDroppedConnection(err)) {
          await new Promise((resolve) => setTimeout(resolve, CONNECTION_PAUSE_MS))
        } else if (EXPIRED_TOKEN.has(err.name)) {
          await sdkClient.config.credentials?.({ forceRefresh: true })
        } else if (!isExpiredSignature(err)) {
          throw err
        }
        return next(args)
      }
    },
    { step: 'build', name: 'retryAfterFreeze' }
  )
  return client
}
