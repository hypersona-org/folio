import { describe, expect, it } from 'vitest'
import type { Item } from '@/notebook'
import { arrange, calendarMonth, dueOn, thisWeek } from './arrange'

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

  it('puts the newest first by default', () => {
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

describe('thisWeek', () => {
  it('shows late, seven days and no date', () => {
    const groups = thisWeek([
      item('late', { due: day(10, 18) }),
      item('late but done', { due: day(10, 18), actionStatus: 'CompletedActionStatus' }),
      item('today', { due: day(10, 20) }),
      item('next thursday', { due: day(10, 26) }),
      item('too far', { due: day(10, 27) }),
      item('undated'),
    ], NOW)
    expect(groups.map(group => group.key)).toEqual(['late', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', 'none'])
    expect(groups[0]!.items.map(each => each.key)).toEqual(['late'])
    expect(groups[1]!.name).toMatch(/^Today · Friday 20 Nov/)
    expect(groups[7]!.items.map(each => each.key)).toEqual(['next thursday'])
    expect(groups[8]!.items.map(each => each.key)).toEqual(['undated'])
  })

  it('leaves out the late group when nothing is late', () => {
    expect(thisWeek([], NOW)[0]!.key).toBe('2026-11-20')
  })
})

describe('dueOn', () => {
  it('stores a picked day as the start of that local day', () => {
    expect(dueOn('2026-11-26')).toBe(new Date(2026, 10, 26).toISOString())
  })
})
