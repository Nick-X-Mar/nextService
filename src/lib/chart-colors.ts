/**
 * The brand's colours for the admin's charts. Recharts draws SVG and takes
 * colour values, not Tailwind classes, so these mirror tailwind.config.js:
 * change one, change the other. The charts were in Material's default purple
 * (#6750A4), a colour the app uses nowhere else.
 */
export const CHART_COLORS = {
  primary: '#8a5100',
  primaryContainer: '#ff9900',
  primaryFixedDim: '#ffb86f',
  error: '#ba1a1a',
  grid: '#dbc2ad', // outline-variant
} as const

export const CHART_TOOLTIP_STYLE = { borderRadius: 12, border: `1px solid ${CHART_COLORS.grid}`, fontSize: 12 }
