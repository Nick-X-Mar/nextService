import type { NextRequest } from 'next/server'
import { logEvent } from '@/utils/eventLogger'
import type { EventNameValue, LogEventInput } from '@/types/events'

type Handler<C> = (request: NextRequest, context: C) => Promise<Response>

/** What a refused call is filed under; the status, code and message are added to it. */
export type FailureDescription = Omit<LogEventInput, 'eventName'>

/**
 * Records every refusal of a route as one event, with the status and the code and
 * message the person was shown, so a step people fail at is visible however many
 * ways it can fail. `describe` reads the ids off the request (its body comes as
 * parsed JSON, or null) and must keep what it files free of anything personal.
 */
export function withFailureEvent<C>(
  eventName: EventNameValue,
  handler: Handler<C>,
  describe: (request: NextRequest, context: C, body: Record<string, unknown> | null) => FailureDescription | Promise<FailureDescription>
): Handler<C> {
  return async (request, context) => {
    const copy = request.clone()
    const response = await handler(request, context)
    if (response.status < 400) return response

    try {
      const reply = (await response.clone().json().catch(() => null)) as { code?: unknown; error?: unknown } | null
      const body = (await copy.json().catch(() => null)) as Record<string, unknown> | null
      const filed = await describe(request, context, body && typeof body === 'object' ? body : null)
      await logEvent({
        ...filed,
        eventName,
        metadata: {
          ...filed.metadata,
          status: response.status,
          code: typeof reply?.code === 'string' ? reply.code : undefined,
          error: typeof reply?.error === 'string' ? reply.error.slice(0, 200) : undefined,
        },
      })
    } catch (err) {
      console.error('[failureEvents] could not record a refusal:', eventName, err)
    }
    return response
  }
}
