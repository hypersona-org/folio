import { afterEach, describe, expect, it } from 'vitest'
import { linesKey, waitingLines } from './lines'

const PERSONA = 'p1'
const kept = () => window.localStorage.getItem(linesKey(PERSONA))
const line = (text: string) => ({ page: 'page', todo: 'todo', name: text, text })
afterEach(() => window.localStorage.clear())

describe('the to-do lines that wait for the address of their to-do', () => {
  it('are there when Folio opens again, with what they say by then, and go once they are linked', () => {
    const lines = waitingLines(PERSONA)
    lines.add('a', line('Buy string'))
    lines.says('a', 'Buy string and canes')
    lines.says('b', 'A line that does not wait')
    expect(waitingLines(PERSONA).all()).toEqual([['a', { page: 'page', todo: 'todo', name: 'Buy string', text: 'Buy string and canes' }]])
    lines.drop('b')
    lines.drop('a')
    expect(kept()).toBeNull()
  })

  it('go with a disconnect, and none comes after it', () => {
    const lines = waitingLines(PERSONA)
    lines.add('a', line('Buy string'))
    lines.forget()
    lines.add('b', line('Call Jonas'))
    expect(kept()).toBeNull()
  })

  it('wait in this tab where the browser keeps nothing for the site', () => {
    const lines = waitingLines(PERSONA, () => { throw new Error('denied') })
    lines.add('a', line('Buy string'))
    lines.add('b', line('Call Jonas'))
    lines.drop('a')
    expect(lines.all().map(([key]) => key)).toEqual(['b'])
  })

  it('read nothing from a note that is not theirs', () => {
    window.localStorage.setItem(linesKey(PERSONA), 'not JSON')
    expect(waitingLines(PERSONA).all()).toEqual([])
  })
})
