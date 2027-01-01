import { describe, expect, it } from 'vitest'
import { excerpt, found, marked, matches, recents, shortcutLabel } from './switcher'

describe('finding by name in the quick switcher', () => {
  it('finds a title that holds every typed word, in any order and case', () => {
    expect(found('Garlic in bed 2', 'garlic')).toBe(true)
    expect(found('Garlic in bed 2', 'BED gar')).toBe(true)
    expect(found('Garlic in bed 2', 'garlic shed')).toBe(false)
  })

  it('finds everything when nothing is typed', () => {
    expect(found('Anything', '')).toBe(true)
    expect(found('Anything', '   ')).toBe(true)
  })

  it('marks the typed words in the title and leaves the rest', () => {
    expect(marked('Plant the garlic before the frost', 'garlic')).toEqual([
      { text: 'Plant the ', hit: false },
      { text: 'garlic', hit: true },
      { text: ' before the frost', hit: false },
    ])
    expect(marked('Garlic, garlic', 'gar')).toEqual([
      { text: 'Gar', hit: true },
      { text: 'lic, ', hit: false },
      { text: 'gar', hit: true },
      { text: 'lic', hit: false },
    ])
    expect(marked('No match', '')).toEqual([{ text: 'No match', hit: false }])
  })

  it('names the shortcut for the device', () => {
    expect(shortcutLabel('MacIntel')).toBe('⌘K')
    expect(shortcutLabel('Win32')).toBe('Ctrl K')
    expect(shortcutLabel('Linux x86_64')).toBe('Ctrl K')
  })
})

describe('finding by text in the quick switcher', () => {
  it('gives the words around what was typed, with dots where the text goes on', () => {
    const text = '## Beds\n\nAfter the beans of last summer, the onions and **garlic** go in bed 2 this year, by the shed.'
    expect(excerpt(text, 'garlic')).toBe('“…summer, the onions and garlic go in bed 2 this year,…”')
    expect(excerpt('Garlic bread', 'garlic')).toBe('“Garlic bread”')
  })

  it('finds words with a hyphen as they are written', () => {
    expect(excerpt('The follow-up is on 2027-02-01.', 'follow-up')).toContain('follow up')
    expect(excerpt('The follow-up is on 2027-02-01.', '2027-02-01')).toContain('2027 02 01')
    expect(excerpt('The onions go in bed 2', '-')).toBeUndefined()
  })

  it('shows the name of a toggle and what is inside, without its tags', () => {
    const text = '<details open>\n<summary>Bread &amp; butter</summary>\n\nA towel and soap\n\n</details>\n\nAfter.'
    expect(excerpt(text, 'towel', 40)).toBe('“Bread & butter A towel and soap After.”')
    expect(excerpt(text, 'bread & butter', 1)).toBe('“Bread &…”')
    expect(excerpt(text, 'summary')).toBeUndefined()
  })

  it('puts the things with that name first, then those that say it, each in the order they had', () => {
    const things = [['a', 'garlic'], ['b garlic', ''], ['c', ''], ['d', 'the garlic'], ['e garlic', 'garlic']] as const
    expect(matches(things, 'garlic', each => each[0], each => each[1]).map(({ thing, inside }) => [thing[0], inside])).toEqual([['b garlic', undefined], ['e garlic', undefined], ['a', '“garlic”'], ['d', '“the garlic”']])
    expect(matches(things, '', each => each[0], each => each[1])).toHaveLength(5)
  })

  it('has nothing for a text without every typed word, or when nothing is typed', () => {
    expect(excerpt('The onions go in bed 2', 'garlic')).toBeUndefined()
    expect(excerpt('The onions go in bed 2', 'onions shed')).toBeUndefined()
    expect(excerpt('The onions go in bed 2', '')).toBeUndefined()
  })
})

describe('what was opened last', () => {
  const memory = () => {
    const kept = new Map<string, string>()
    return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) }
  }
  const id = (name: string) => name

  it('puts the things opened before first, newest first, and keeps the others in their order', () => {
    const recent = recents('docs', memory())
    recent.touch('Weekend')
    recent.touch('Shed')
    expect(recent.sort(['Garden plan', 'Weekend', 'Recipes', 'Shed'], id)).toEqual(['Shed', 'Weekend', 'Garden plan', 'Recipes'])
    recent.touch('Weekend')
    expect(recent.sort(['Garden plan', 'Weekend', 'Shed'], id)).toEqual(['Weekend', 'Shed', 'Garden plan'])
  })

  it('keeps each app apart, and the given order when the browser keeps nothing', () => {
    const storage = memory()
    recents('docs', storage).touch('Weekend')
    expect(recents('slides', storage).sort(['Garden plan', 'Weekend'], id)).toEqual(['Garden plan', 'Weekend'])
    const closed = { getItem: () => { throw new Error('closed') }, setItem: () => { throw new Error('closed') } }
    const recent = recents('docs', closed)
    recent.touch('Weekend')
    expect(recent.sort(['Garden plan', 'Weekend'], id)).toEqual(['Garden plan', 'Weekend'])
  })
})
