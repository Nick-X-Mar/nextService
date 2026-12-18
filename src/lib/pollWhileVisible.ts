/**
 * Calls `fn` every `intervalMs` while the page is in front, and at once when
 * it comes back to the front (tab shown again, window focused, app resumed).
 * A page in the background asks nothing: tabs left open all day used to poll
 * every 30s for nobody — in December 2026 the notifications summary alone was
 * 78% of all API calls. Whatever a poll shows (a badge, the "(2)" in the tab
 * title) is brought up to date the moment the page is looked at again.
 *
 * The caller makes the first call itself. Returns the cleanup.
 */
export function pollWhileVisible(fn: () => void, intervalMs: number): () => void {
  let last = 0
  const tick = () => {
    if (document.visibilityState !== 'visible') return
    // Coming back fires both visibilitychange and focus: one call is enough.
    if (Date.now() - last < 1_000) return
    last = Date.now()
    fn()
  }
  const id = setInterval(tick, intervalMs)
  document.addEventListener('visibilitychange', tick)
  window.addEventListener('focus', tick)
  return () => {
    clearInterval(id)
    document.removeEventListener('visibilitychange', tick)
    window.removeEventListener('focus', tick)
  }
}
