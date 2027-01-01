import { describe, expect, it } from 'vitest'
import { quick } from './quick'

// Thursday 31 December 2026.
const now = new Date(2026, 11, 31, 15, 20)
const day = (year: number, month: number, date: number) => new Date(year, month - 1, date).toISOString()

describe('the line a to-do is typed in', () => {
  it.each([
    ['Call the printer tomorrow', 'Call the printer', day(2027, 1, 1)],
    ['Call the printer today', 'Call the printer', day(2026, 12, 31)],
    ['Send the offer by Friday', 'Send the offer', day(2027, 1, 1)],
    ['Send the offer, before friday', 'Send the offer', day(2027, 1, 1)],
    ['Water the plants Thursday', 'Water the plants', day(2027, 1, 7)],
    ['Order the cake Saturday 9 January', 'Order the cake', day(2027, 1, 9)],
    ['Order the cake on 9 January', 'Order the cake', day(2027, 1, 9)],
    ['Renew the passport 3 March 2028', 'Renew the passport', day(2028, 3, 3)],
    ['Ask again in two weeks', 'Ask again', day(2027, 1, 14)],
    ['Ask again in 3 days', 'Ask again', day(2027, 1, 3)],
    ['  Call   the printer   TOMORROW ', 'Call the printer', day(2027, 1, 1)],
  ])('reads the day at the end of “%s”', (words, name, due) => {
    expect(quick(words, now)).toEqual({ name, due })
  })

  it('keeps a time in the name, since a to-do has a day and no hour', () => {
    expect(quick('Call the printer tomorrow 14:00', now)).toEqual({ name: 'Call the printer 14:00', due: day(2027, 1, 1) })
    expect(quick('Call the printer tomorrow at 2pm', now)).toEqual({ name: 'Call the printer at 2pm', due: day(2027, 1, 1) })
  })

  it.each([
    'Watch Friday Night Lights',
    'Water the plants every Friday',
    'Fresh basil for Sunday',
    'Nothing before the day after tomorrow',
    'Do not call until Monday',
    'Plan the week of 9 January',
    'Tomorrow',
    'Renew the passport 31 February',
    'Buy 12 eggs',
  ])('leaves “%s” as typed', (words) => {
    expect(quick(words, now)).toEqual({ name: words })
  })

  it('takes the next such day when no year is typed', () => {
    expect(quick('Plant the garlic 1 October', now).due).toBe(day(2027, 10, 1))
    expect(quick('Raise a glass 31 December', now).due).toBe(day(2026, 12, 31))
  })
})
