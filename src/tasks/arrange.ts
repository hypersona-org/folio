// How the views of To-dos order and narrow the to-dos (round v326, 1550:1208, screens 4.1 and 4.2), and how the list and
// the calendar lay them out by their due day. Days are the person's own local days, as in src/dates.ts.
import { daysFromToday, dueToday } from '@/dates'
import type { Item } from '@/notebook'
import { isDone } from '@/notebook'

export type Filter = 'all' | 'open' | 'done' | 'starred' | 'dated'
/** The day a to-do is due: any, today or before, or within the coming week. */
export type When = 'any' | 'late' | 'week'
export type Sort = 'newest' | 'due' | 'name'

export const FILTERS: { id: Filter, name: string }[] = [
  { id: 'all', name: 'All to-dos' },
  { id: 'open', name: 'Not done' },
  { id: 'done', name: 'Done' },
  { id: 'starred', name: 'Starred' },
  { id: 'dated', name: 'With a due date' },
]

export const WHENS: { id: When, name: string }[] = [
  { id: 'any', name: 'Any day' },
  { id: 'late', name: 'Up to today' },
  { id: 'week', name: 'This week' },
]

export const SORTS: { id: Sort, name: string }[] = [
  { id: 'due', name: 'Due date' },
  { id: 'newest', name: 'Newest first' },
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

/** The last day that still shows, counted from today. */
const LAST_DAY = { late: 0, week: 6 }

/** What is still to do and due by then. What is done is no longer due. */
export function dueWithin(items: Item[], when: When, now: Date = new Date()): Item[] {
  if (when === 'any') return items
  return items.filter(item => !isDone(item) && item.entity.data.due !== undefined && daysFromToday(item.entity.data.due, now) <= LAST_DAY[when])
}

/** What a to-do added now needs to show among the others: a day due, or a star. */
export function detailFor(filter: Filter, when: When, now: Date = new Date()): { due?: string, starred?: boolean } {
  return {
    ...(when !== 'any' || filter === 'dated' ? { due: dueToday(now) } : {}),
    ...(filter === 'starred' ? { starred: true } : {}),
  }
}

/** The filters that let a to-do added now show: one that would hide it opens. */
export function showing(filter: Filter, when: When, added: { due?: string, done: boolean }, now: Date = new Date()): { filter: Filter, when: When } {
  const hides = added.done ? filter === 'open' : filter === 'done'
  // Without a day of its own it gets today (detailFor), which every choice of days has.
  const outside = when !== 'any' && (added.done || (added.due !== undefined && daysFromToday(added.due, now) > LAST_DAY[when]))
  return { filter: hides ? 'all' : filter, when: outside ? 'any' : when }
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

export interface Bucket {
  key: 'late' | 'today' | 'week' | 'later' | 'none'
  name: string
  items: Item[]
}

const BUCKETS: readonly { key: Bucket['key'], name: string, until: number }[] = [
  { key: 'late', name: 'Late', until: -1 },
  { key: 'today', name: 'Today', until: 0 },
  { key: 'week', name: 'This week', until: 6 },
  { key: 'later', name: 'Later', until: Infinity },
]

/** The list of what is still to do, by when it is due. The order within a group stays as given; empty groups go. */
export function buckets(items: Item[], now: Date = new Date()): Bucket[] {
  const groups: Bucket[] = [...BUCKETS.map(({ key, name }) => ({ key, name, items: [] })), { key: 'none', name: 'No day', items: [] }]
  for (const item of items) {
    if (isDone(item)) continue
    const due = item.entity.data.due
    const days = due === undefined ? Number.NaN : daysFromToday(due, now)
    const index = BUCKETS.findIndex(each => days <= each.until)
    groups.at(index)!.items.push(item)
  }
  return groups.filter(group => group.items.length > 0)
}

function groupByDay(items: Item[]): Map<string, Item[]> {
  const byDay = new Map<string, Item[]>()
  for (const item of items) {
    const key = dueKey(item)
    if (key !== undefined) byDay.set(key, [...(byDay.get(key) ?? []), item])
  }
  return byDay
}

/** Today, tomorrow and one more day to aim for: Friday, or Monday once Friday is as near as tomorrow. */
export function quickDays(now: Date = new Date()): { name: string, key: string }[] {
  const on = (days: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days))
  const weekday = now.getDay()
  const further = weekday <= 3 ? { name: 'Friday', key: on(5 - weekday) } : { name: 'Monday', key: on(8 - weekday) }
  return [{ name: 'Today', key: on(0) }, { name: 'Tomorrow', key: on(1) }, further]
}

/** The start of a local day given as `YYYY-MM-DD`, as a stored due time (as dueFromInput does). */
export function dueOn(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year!, month! - 1, day).toISOString()
}
