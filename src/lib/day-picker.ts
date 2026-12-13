import { format } from 'date-fns'
import { el } from 'date-fns/locale'
import type { Labels, Modifiers } from 'react-day-picker'

/**
 * What a screen reader hears on every calendar (react-day-picker v9). The
 * `locale` prop translates the month and day names only: the buttons around
 * them said «Go to the Previous Month» and «Today, Κυριακή, 13 Δεκεμβρίου 2026».
 */
export const DAY_PICKER_LABELS: Partial<Labels> = {
  labelPrevious: () => 'Προηγούμενος μήνας',
  labelNext: () => 'Επόμενος μήνας',
  labelNav: () => 'Αλλαγή μήνα',
  labelGrid: (date: Date) => format(date, 'LLLL yyyy', { locale: el }),
  labelDayButton: (date: Date, modifiers: Modifiers) => {
    let label = format(date, 'EEEE d MMMM yyyy', { locale: el })
    if (modifiers?.today) label = `Σήμερα, ${label}`
    if (modifiers?.selected) label = `${label}, επιλεγμένη`
    if (modifiers?.disabled) label = `${label}, μη διαθέσιμη`
    return label
  },
}
