'use client'

import { ReactNode } from 'react'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: ReactNode
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
  /** With `label`, names the switch for a screen reader (`${id}-label`); without
   *  it, the caller's own text must carry the id `${id}-label`. */
  id?: string
  /** The switch's name when no visible text names it. */
  ariaLabel?: string
}

export default function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  size = 'md',
  className = '',
  id,
  ariaLabel,
}: SwitchProps) {
  // Size classes
  const sizeClasses = {
    sm: {
      container: 'h-5 w-9',
      thumb: 'h-4 w-4',
      translate: 'translate-x-4'
    },
    md: {
      container: 'h-6 w-11',
      thumb: 'h-5 w-5',
      translate: 'translate-x-5'
    },
    lg: {
      container: 'h-7 w-12',
      thumb: 'h-6 w-6',
      translate: 'translate-x-5'
    }
  }
  
  const labelSizeClasses = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-lg'
  }
  
  // The design system's colours, not Tailwind's orange/gray; off is `outline`
  // because the old gray-200 track stood at 1.2:1 on the cards it sits on.
  // The `before:` reaches 10px above and below: 44px to the finger.
  const containerClasses = `${sizeClasses[size].container} relative inline-flex flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 before:absolute before:-inset-y-3 before:-inset-x-1 before:content-[''] ${
    checked ? 'bg-primary' : 'bg-outline'
  } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`
  
  const thumbClasses = `${sizeClasses[size].thumb} pointer-events-none inline-block transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
    checked ? sizeClasses[size].translate : 'translate-x-0'
  }`
  
  
  return (
    <div className={`flex items-center ${className}`}>
      <button
        type="button"
        className={containerClasses}
        onClick={() => !disabled && onChange(!checked)}
        disabled={disabled}
        role="switch"
        aria-checked={checked}
        aria-labelledby={id && !ariaLabel ? `${id}-label` : undefined}
        aria-label={ariaLabel}
      >
        <span className={thumbClasses}></span>
      </button>
      {label && (
        <label 
          id={id ? `${id}-label` : undefined}
          className={`ml-3 ${labelSizeClasses[size]} text-on-surface cursor-pointer select-none`}
          onClick={() => !disabled && onChange(!checked)}
        >
          {label}
        </label>
      )}
    </div>
  )
}
