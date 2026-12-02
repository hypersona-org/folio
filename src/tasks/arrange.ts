// How the board's views order and narrow the to-dos (Filter and Sort of frame 372:125), and how the Calendar and
// This week views lay them out by their due day. Days are the person's own local days, as in src/dates.ts.
import { daysFromToday } from '@/dates'
import type { Item } from '@/notebook'
import { isDone } from '@/notebook'

export type Filter = 'all' | 'open' | 'done' | 'starred' | 'dated'
export type Sort = 'newest' | 'due' | 'name'

export const FILTERS: { id: Filter, name: string }[] = [
  { id: 'all', name: 'All to-dos' },
  { id: 'open', name: 'Not done' },
  { id: 'done', name: 'Done' },
  { id: 'starred', name: 'Starred' },
  { id: 'dated', name: 'With a due date' },
]

export const SORTS: { id: Sort, name: string }[] = [
  { id: 'newest', name: 'Newest first' },
  { id: 'due', name: 'Due date' },
  { id: 'name', name: 'Name' },
]

const NAMES = new Intl.Collator('en-GB', { sensitivity: 'base', numeric: true })

function keep(item: Item, filter: Filter): boolean {
  switch (filter) {
    case 'all': return true
    case 'open': return !isDone(item)
    case 'done': return isDone(item)
    case 'starred': return item.entity.data.starred === true
    case 'dated': return item.entity.data.due !== undefined
  }
}

/** The to-dos that pass the filter, in the chosen order. To-dos without a due date come last when sorting by it. */
export function arrange(items: Item[], filter: Filter, sort: Sort): Item[] {
  const kept = items.filter(item => keep(item, filter))
  const newest = (left: Item, right: Item) => right.entity.data.dateCreated.localeCompare(left.entity.data.dateCreated)
  switch (sort) {
    case 'newest': return kept.sort(newest)
    case 'name': return kept.sort((left, right) => NAMES.compare(left.entity.data.name, right.entity.data.name) || newest(left, right))
    case 'due': return kept.sort((left, right) => {
      const a = left.entity.data.due
      const b = right.entity.data.due
      if (a === undefined || b === undefined) return a === b ? newest(left, right) : a === undefined ? 1 : -1
      return new Date(a).getTime() - new Date(b).getTime() || newest(left, right)
    })
  }
}

/** A local day as `YYYY-MM-DD`. */
export function dayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** The local day a to-do is due, as `YYYY-MM-DD`, or undefined. */
export function dueKey(item: Item): string | undefined {
  const due = item.entity.data.due
  if (due === undefined) return undefined
  const date = new Date(due)
  return Number.isNaN(date.getTime()) ? undefined : dayKey(date)
}

export interface CalendarDay {
  key: string
  date: Date
  /** False for the days of the weeks before and after the month that fill the grid. */
  inMonth: boolean
  today: boolean
  items: Item[]
}

/** The weeks of a month, Monday first, each day with the to-dos due on it. */
export function calendarMonth(items: Item[], month: Date, now: Date = new Date()): CalendarDay[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first)
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7))
  const byDay = groupByDay(items)
  const todayKey = dayKey(now)
  const weeks: CalendarDay[][] = []
  const cursor = new Date(start)
  do {
    const week: CalendarDay[] = []
    for (let index = 0; index < 7; index++) {
      const key = dayKey(cursor)
      week.push({ key, date: new Date(cursor), inMonth: cursor.getMonth() === first.getMonth(), today: key === todayKey, items: byDay.get(key) ?? [] })
      cursor.setDate(cursor.getDate() + 1)
    }
    weeks.push(week)
  } while (cursor.getMonth() === first.getMonth())
  return weeks
}

export interface WeekGroup {
  /** `late`, a day as `YYYY-MM-DD`, or `none`. */
  key: string
  name: string
  items: Item[]
}

/**
 * The This week view: open to-dos that are late, then each of the next seven days (today first, empty days kept so the
 * week reads as a week), then to-dos without a date. Done to-dos show on their due day only.
 */
export function thisWeek(items: Item[], now: Date = new Date()): WeekGroup[] {
  const late: Item[] = []
  const none: Item[] = []
  const byDay = new Map<string, Item[]>()
  for (const item of items) {
    const due = item.entity.data.due
    if (due === undefined) {
      if (!isDone(item)) none.push(item)
      continue
    }
    const days = daysFromToday(due, now)
    if (days < 0) {
      if (!isDone(item)) late.push(item)
    }
    else if (days < 7) {
      const key = dueKey(item)!
      byDay.set(key, [...(byDay.get(key) ?? []), item])
    }
  }
  const groups: WeekGroup[] = []
  if (late.length > 0) groups.push({ key: 'late', name: 'Late', items: late })
  for (let offset = 0; offset < 7; offset++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    const key = dayKey(day)
    groups.push({ key, name: weekDayName(day, offset), items: byDay.get(key) ?? [] })
  }
  groups.push({ key: 'none', name: 'No date', items: none })
  return groups
}

function weekDayName(day: Date, offset: number): string {
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).format(day)
  if (offset === 0) return `Today · ${date}`
  if (offset === 1) return `Tomorrow · ${date}`
  return date
}

function groupByDay(items: Item[]): Map<string, Item[]> {
  const byDay = new Map<string, Item[]>()
  for (const item of items) {
    const key = dueKey(item)
    if (key !== undefined) byDay.set(key, [...(byDay.get(key) ?? []), item])
  }
  return byDay
}

/** The start of a local day given as `YYYY-MM-DD`, as a stored due time (as dueFromInput does). */
export function dueOn(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year!, month! - 1, day).toISOString()
}
