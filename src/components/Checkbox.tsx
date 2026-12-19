'use client'

import { useId, type ReactNode } from 'react'

interface CheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: ReactNode
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
  id?: string
}

export default function Checkbox({
  checked,
  onChange,
  label,
  disabled = false,
  size = 'md',
  className = '',
  id
}: CheckboxProps) {
  // The label has to belong to the box, or tapping it does nothing.
  const ownId = useId()
  const inputId = id ?? ownId

  // Size classes
  const sizeClasses = {
    sm: 'h-4 w-4',
    md: 'h-5 w-5',
    lg: 'h-6 w-6'
  }
  
  const labelSizeClasses = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-lg'
  }
  
  const checkboxClasses = `${sizeClasses[size]} text-orange-600 bg-gray-100 border-gray-300 rounded focus:ring-orange-500 focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed`
  
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.checked)
  }
  
  return (
    <div className={`flex items-center ${className}`}>
      <input
        id={inputId}
        type="checkbox"
        checked={checked}
        onChange={handleChange}
        disabled={disabled}
        className={checkboxClasses}
      />
      {label && (
        <label 
          htmlFor={inputId}
          className={`ml-2 ${labelSizeClasses[size]} text-gray-700 cursor-pointer select-none`}
        >
          {label}
        </label>
      )}
    </div>
  )
}
