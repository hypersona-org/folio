// Due dates and "added" lines. A due time is stored as a date and time; the app sets it to the
// start of a day in the person's own time zone and reads it back as that day.

const DAY = 24 * 60 * 60 * 1000

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Whole days from today to the day of `iso`, in local time. Negative when it has passed. */
export function daysFromToday(iso: string, now: Date = new Date()): number {
  return Math.round((startOfDay(new Date(iso)).getTime() - startOfDay(now).getTime()) / DAY)
}

function dayAndMonth(date: Date, now: Date): string {
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' }
  if (date.getFullYear() !== now.getFullYear()) {
    options.year = 'numeric'
  }
  return new Intl.DateTimeFormat('en-GB', options).format(date)
}

/** The short label on a row: Today, Tomorrow, a weekday within the week, or a date. */
export function dueLabel(iso: string, now: Date = new Date()): string {
  const days = daysFromToday(iso, now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  const date = new Date(iso)
  if (days > 1 && days < 7) {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(date)
  }
  return dayAndMonth(date, now)
}

/** The long form in the detail panel, such as "Sunday 16 November". */
export function dueLong(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(date)
  return `${weekday} ${dayAndMonth(date, now)}`
}

/** The value of a date field (`YYYY-MM-DD`, local) as the stored date and time. */
export function dueFromInput(value: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return undefined
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toISOString()
}

/** A stored due time as the value of a date field. */
export function dueToInput(iso: string | undefined): string {
  if (iso === undefined) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The start of today, as a due time. */
export function dueToday(now: Date = new Date()): string {
  return startOfDay(now).toISOString()
}

/** "today", "yesterday", or a date: when something was added, for a row. */
export function addedShort(iso: string, now: Date = new Date()): string {
  const days = daysFromToday(iso, now)
  if (days === 0) return 'today'
  if (days === -1) return 'yesterday'
  return dayAndMonth(new Date(iso), now)
}

/** The footer of the detail panel, such as "Added today at 10:02". */
export function addedLong(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(date)
  const days = daysFromToday(iso, now)
  if (days === 0) return `Added today at ${time}`
  if (days === -1) return `Added yesterday at ${time}`
  return `Added ${dayAndMonth(date, now)}`
}
