'use client'

/**
 * The count on a nav destination. When some of it arrived since the user last
 * opened that screen (`pulse`, from useAttention) a ring beats behind it, so a
 * garage glancing at an open app sees that something came in, not just that
 * something is there. Still for anyone who asked their device for less motion.
 */
export default function NavBadge({
  count,
  label,
  pulse = false,
  size = 'sm',
  className = '',
}: {
  count: number
  /** What the number counts, for a screen reader. */
  label?: string
  pulse?: boolean
  size?: 'sm' | 'md'
  className?: string
}) {
  if (count <= 0) return null
  const box = size === 'sm' ? 'h-4 min-w-4 px-1' : 'h-5 min-w-5 px-1.5'
  return (
    <span className={`inline-flex ${className}`}>
      <span className="relative inline-flex">
        {pulse && (
          <span aria-hidden="true" className="absolute inset-0 rounded-full bg-primary-container animate-ping motion-reduce:hidden" />
        )}
        <span
          aria-label={`${pulse ? 'Ήρθαν νέα: ' : ''}${count} ${label ?? 'νέα'}`}
          className={`relative bg-primary text-on-primary text-[10px] font-bold leading-none rounded-full flex items-center justify-center ${box}`}
        >
          {count > 9 ? '9+' : count}
        </span>
      </span>
    </span>
  )
}
