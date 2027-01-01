import { describe, expect, it } from 'vitest'
import type { Item } from '@/notebook'
import { arrange, buckets, calendarMonth, detailFor, dueOn, dueWithin, quickDays, showing } from './arrange'

const NOW = new Date(2026, 10, 20, 9, 30) // Friday 20 November 2026, local

function item(name: string, extra: Partial<Item['entity']['data']> = {}): Item {
  return {
    key: name,
    fresh: false,
    entity: { data: { name, actionStatus: 'PotentialActionStatus', dateCreated: '2026-11-01T08:00:00.000Z', ...extra } },
  }
}

const day = (month: number, date: number) => new Date(2026, month, date).toISOString()

describe('arrange', () => {
  const items = [
    item('plant the garlic', { due: day(10, 28), dateCreated: '2026-11-03T08:00:00.000Z' }),
    item('Buy roofing felt', { dateCreated: '2026-11-05T08:00:00.000Z', starred: true }),
    item('Order seed potatoes', { due: day(10, 26), dateCreated: '2026-11-02T08:00:00.000Z' }),
    item('Dig over bed 2', { actionStatus: 'CompletedActionStatus', dateCreated: '2026-11-04T08:00:00.000Z' }),
  ]
  const names = (list: Item[]) => list.map(each => each.entity.data.name)

  it('puts the newest first', () => {
    expect(names(arrange(items, 'all', 'newest'))).toEqual(['Buy roofing felt', 'Dig over bed 2', 'plant the garlic', 'Order seed potatoes'])
  })

  it('sorts by due date with undated to-dos last', () => {
    expect(names(arrange(items, 'all', 'due'))).toEqual(['Order seed potatoes', 'plant the garlic', 'Buy roofing felt', 'Dig over bed 2'])
  })

  it('sorts by name without regard to case', () => {
    expect(names(arrange(items, 'all', 'name'))).toEqual(['Buy roofing felt', 'Dig over bed 2', 'Order seed potatoes', 'plant the garlic'])
  })

  it('filters', () => {
    expect(names(arrange(items, 'done', 'newest'))).toEqual(['Dig over bed 2'])
    expect(names(arrange(items, 'open', 'newest'))).toHaveLength(3)
    expect(names(arrange(items, 'starred', 'newest'))).toEqual(['Buy roofing felt'])
    expect(names(arrange(items, 'dated', 'due'))).toEqual(['Order seed potatoes', 'plant the garlic'])
  })

  it('does not change the list it is given', () => {
    const copy = [...items]
    arrange(items, 'all', 'name')
    expect(items).toEqual(copy)
  })
})

describe('calendarMonth', () => {
  it('lays November 2026 out in Monday-first weeks with the to-dos on their day', () => {
    const weeks = calendarMonth([item('Order seed potatoes', { due: day(10, 26) })], NOW, NOW)
    expect(weeks).toHaveLength(6) // 1 November 2026 is a Sunday
    expect(weeks[0]![0]!.key).toBe('2026-10-26')
    expect(weeks[0]![6]!.key).toBe('2026-11-01')
    expect(weeks[0]![0]!.inMonth).toBe(false)
    const thursday = weeks.flat().find(each => each.key === '2026-11-26')!
    expect(thursday.items.map(each => each.key)).toEqual(['Order seed potatoes'])
    expect(weeks.flat().filter(each => each.today).map(each => each.key)).toEqual(['2026-11-20'])
  })
})

describe('buckets', () => {
  it('groups what is still to do by when it is due, in the order given, and leaves empty groups out', () => {
    const groups = buckets([
      item('next thursday', { due: day(10, 26) }),
      item('late', { due: day(10, 18) }),
      item('late but done', { due: day(10, 18), actionStatus: 'CompletedActionStatus' }),
      item('tomorrow', { due: day(10, 21) }),
      item('a week from now', { due: day(10, 27) }),
      item('undated'),
    ], NOW)
    expect(groups.map(group => [group.name, group.items.map(each => each.key)])).toEqual([
      ['Late', ['late']],
      ['This week', ['next thursday', 'tomorrow']],
      ['Later', ['a week from now']],
      ['No day', ['undated']],
    ])
    expect(buckets([item('today', { due: day(10, 20) })], NOW).map(group => group.name)).toEqual(['Today'])
  })
})

describe('dueWithin', () => {
  const items = [
    item('late', { due: day(10, 18) }),
    item('late but done', { due: day(10, 18), actionStatus: 'CompletedActionStatus' }),
    item('today', { due: day(10, 20) }),
    item('next thursday', { due: day(10, 26) }),
    item('a week from now', { due: day(10, 27) }),
    item('undated'),
  ]

  it('keeps what is still to do by today, or within the coming week', () => {
    expect(dueWithin(items, 'late', NOW).map(each => each.key)).toEqual(['late', 'today'])
    expect(dueWithin(items, 'week', NOW).map(each => each.key)).toEqual(['late', 'today', 'next thursday'])
    expect(dueWithin(items, 'any', NOW)).toHaveLength(6)
  })

  it('gives a new to-do what it needs to show among them', () => {
    expect(detailFor('all', 'any', NOW)).toEqual({})
    expect(detailFor('starred', 'week', NOW)).toEqual({ due: day(10, 20), starred: true })
    expect(detailFor('dated', 'any', NOW)).toEqual({ due: day(10, 20) })
  })

  it('opens the filter that would hide a new to-do, and no other', () => {
    const open = (due?: string) => ({ due, done: false })
    expect(showing('open', 'late', open(), NOW)).toEqual({ filter: 'open', when: 'late' })
    expect(showing('open', 'late', open(day(10, 21)), NOW)).toEqual({ filter: 'open', when: 'any' })
    expect(showing('starred', 'week', open(day(10, 26)), NOW)).toEqual({ filter: 'starred', when: 'week' })
    expect(showing('starred', 'week', open(day(10, 27)), NOW)).toEqual({ filter: 'starred', when: 'any' })
    expect(showing('done', 'week', open(), NOW)).toEqual({ filter: 'all', when: 'week' })
    expect(showing('open', 'week', { done: true }, NOW)).toEqual({ filter: 'all', when: 'any' })
    expect(showing('done', 'any', { done: true }, NOW)).toEqual({ filter: 'done', when: 'any' })
  })
})

describe('dueOn', () => {
  it('stores a picked day as the start of that local day', () => {
    expect(dueOn('2026-11-26')).toBe(new Date(2026, 10, 26).toISOString())
  })
})

describe('The days offered on a to-do', () => {
  const offered = (day: number) => quickDays(new Date(2026, 11, day, 18)).map(each => `${each.name} ${each.key.slice(-2)}`)

  it('are today, tomorrow and Friday, or Monday when Friday is here or past', () => {
    // 27 December 2026 is a Sunday.
    expect(offered(27)).toEqual(['Today 27', 'Tomorrow 28', 'Friday 01'])
    expect(offered(30)).toEqual(['Today 30', 'Tomorrow 31', 'Friday 01'])
    expect(offered(31)).toEqual(['Today 31', 'Tomorrow 01', 'Monday 04'])
    expect(offered(26)).toEqual(['Today 26', 'Tomorrow 27', 'Monday 28'])
  })
})
