import { describe, expect, it } from 'vitest'
import { addedLong, addedShort, daysFromToday, dueFromInput, dueLabel, dueLong, dueToInput, dueToday } from './dates'

const now = new Date(2026, 10, 15, 14, 30)
const day = (offset: number) => new Date(2026, 10, 15 + offset).toISOString()

describe('due dates', () => {
  it('counts whole local days from today', () => {
    expect(daysFromToday(day(0), now)).toBe(0)
    expect(daysFromToday(new Date(2026, 10, 15, 23, 59).toISOString(), now)).toBe(0)
    expect(daysFromToday(day(3), now)).toBe(3)
    expect(daysFromToday(day(-2), now)).toBe(-2)
  })

  it('names a due day the short way', () => {
    expect(dueLabel(day(0), now)).toBe('Today')
    expect(dueLabel(day(1), now)).toBe('Tomorrow')
    expect(dueLabel(day(-1), now)).toBe('Yesterday')
    expect(dueLabel(day(5), now)).toBe('Friday')
    expect(dueLabel(day(9), now)).toBe('24 November')
    expect(dueLabel(new Date(2027, 0, 3).toISOString(), now)).toBe('3 January 2027')
  })

  it('names a due day the long way', () => {
    expect(dueLong(day(1), now)).toBe('Monday 16 November')
  })

  it('turns a date field into a stored time and back', () => {
    const stored = dueFromInput('2026-11-16')
    expect(stored).toBe(new Date(2026, 10, 16).toISOString())
    expect(dueToInput(stored)).toBe('2026-11-16')
    expect(dueFromInput('')).toBeUndefined()
    expect(dueToInput(undefined)).toBe('')
    expect(dueToInput('not a date')).toBe('')
    expect(dueToday(now)).toBe(day(0))
  })

  it('says when a to-do was added', () => {
    const added = new Date(2026, 10, 15, 10, 2).toISOString()
    expect(addedShort(added, now)).toBe('today')
    expect(addedShort(day(-1), now)).toBe('yesterday')
    expect(addedShort(day(-5), now)).toBe('10 November')
    expect(addedLong(added, now)).toBe('Added today at 10:02')
    expect(addedLong(new Date(2026, 10, 14, 9, 5).toISOString(), now)).toBe('Added yesterday at 09:05')
    expect(addedLong(day(-5), now)).toBe('Added 10 November')
  })
})
