'use client'

interface DateRangePickerProps {
  from: string
  to: string
  onChange: (from: string, to: string) => void
  presets?: boolean
  /** Offers an "All time" preset, which clears both dates. */
  allTime?: boolean
}

const presetRanges = [
  { label: 'Today', days: 0 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
]

function daysAgo(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().split('T')[0]
}

function today(): string {
  return new Date().toISOString().split('T')[0]
}

export default function DateRangePicker({ from, to, onChange, presets = true, allTime = false }: DateRangePickerProps) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      {presets && (
        <div className="flex gap-1 flex-wrap">
          {allTime && (
            <button
              onClick={() => onChange('', '')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                !from && !to
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-high text-on-surface/70 hover:bg-surface-container-highest'
              }`}
            >
              All time
            </button>
          )}
          {presetRanges.map((p) => {
            const presetFrom = daysAgo(p.days)
            const presetTo = today()
            const isActive = from === presetFrom && to === presetTo
            return (
              <button
                key={p.label}
                onClick={() => onChange(presetFrom, presetTo)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high text-on-surface/70 hover:bg-surface-container-highest'
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>
      )}
      <div className="flex items-center gap-2 max-w-full">
        <input
          type="date"
          value={from}
          aria-label="Από"
          onChange={(e) => onChange(e.target.value, to)}
          className="min-w-0 flex-1 px-3 py-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-lowest text-sm text-on-surface"
        />
        <span className="text-on-surface/60 text-sm">to</span>
        <input
          type="date"
          value={to}
          aria-label="Έως"
          onChange={(e) => onChange(from, e.target.value)}
          className="min-w-0 flex-1 px-3 py-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-lowest text-sm text-on-surface"
        />
      </div>
    </div>
  )
}
