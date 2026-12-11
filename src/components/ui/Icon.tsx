'use client'

interface IconProps {
  name: string
  filled?: boolean
  className?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  onClick?: () => void
}

const sizeMap = {
  sm: 'text-sm',
  md: 'text-xl',
  lg: 'text-2xl',
  xl: 'text-4xl',
}

/**
 * The icon's name goes in `data-icon` and is drawn by CSS (`globals.css`), not
 * written as the span's text. As text, "arrow_forward" and "check_circle" were
 * part of every page for anything that reads a page as text: search snippets,
 * AI crawlers, copy and paste. On the homepage that was 77 words out of 1,000.
 *
 * An icon is decoration next to a label, so it is hidden from the accessibility
 * tree: a browser reads the CSS-drawn name into its button's or link's name
 * ("build Δες την εργασία"). A control that is only an icon therefore needs an
 * `aria-label` of its own.
 */
export default function Icon({ name, filled = false, className = '', size = 'md', onClick }: IconProps) {
  return (
    <span
      className={`material-symbols-outlined ${sizeMap[size]} ${className}`}
      style={filled ? { fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 24" } : undefined}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      aria-hidden={onClick ? undefined : true}
      data-icon={name}
    />
  )
}
