import { describe, expect, it } from 'vitest'
import type { Suggestion } from './suggestions'
import { apply, isBlock, kindOf, label, locate, summary } from './suggestions'

const PAGE = 'http://hypersona.test/p/persona-1/r/page-1'
const RECORD = 'http://hypersona.test/p/persona-1/r/suggestion-1'

const markdown = `This year the shed finally gets a new roof before March.

Plan the beds on Saturday.

## Beds

- [ ] Order seed potatoes
`

function suggestion(fields: Partial<Suggestion>): Suggestion {
  return { resource: RECORD, etag: '"1"', id: `${RECORD}#it`, about: PAGE, replies: [], ...fields }
}

describe('suggestions', () => {
  it('replaces the text it names and keeps the rest', () => {
    const s = suggestion({ before: 'before March', after: 'in February' })
    expect(kindOf(s)).toBe('replace')
    expect(label(s)).toBe('Replace')
    expect(summary(s)).toBe('"before March" with "in February"')
    expect(apply(markdown, s)).toContain('a new roof in February.')
  })

  it('uses the anchor to tell two equal passages apart', () => {
    const text = 'one cat. two cat.'
    expect(locate(text, suggestion({ before: 'cat', after: 'dog', anchor: 'two ' }))).toEqual({ from: 13, to: 16 })
  })

  it('inserts after the anchor, or at the end without one', () => {
    expect(apply('ab', suggestion({ after: 'X', anchor: 'a' }))).toBe('aXb')
    expect(apply('ab', suggestion({ after: 'X' }))).toBe('abX')
  })

  it('puts a new section after the paragraph its anchor ends in', () => {
    const s = suggestion({ after: '## Watering while I am in Lisbon\n\nAnna waters the beds.', anchor: 'Plan the beds' })
    expect(isBlock(s)).toBe(true)
    expect(label(s)).toBe('Add section')
    expect(summary(s)).toBe('Watering while I am in Lisbon')
    expect(apply(markdown, s)).toBe(`This year the shed finally gets a new roof before March.

Plan the beds on Saturday.

## Watering while I am in Lisbon

Anna waters the beds.

## Beds

- [ ] Order seed potatoes
`)
  })

  it('removes, and says where in the file', () => {
    const s = suggestion({ before: ' finally', part: 'Slide 2' })
    expect(apply(markdown, s)).toContain('the shed gets')
    expect(label(s)).toBe('Slide 2 · Remove')
  })

  it('no longer fits when its text is gone', () => {
    expect(apply('Nothing here', suggestion({ before: 'before March', after: 'x' }))).toBeUndefined()
  })
})

describe('block suggestions', () => {
  const insert = (after: string) => suggestion({ after })

  it('counts an empty line, also one with spaces, as a block', () => {
    expect(isBlock(insert('one\n\ntwo'))).toBe(true)
    expect(isBlock(insert('one\n \t\ntwo'))).toBe(true)
    expect(isBlock(insert('one\ntwo'))).toBe(false)
    expect(isBlock(insert('  ### Heading'))).toBe(true)
    expect(isBlock(insert('words #1 here'))).toBe(false)
  })

  it('summarises by the first heading with text, else by the words', () => {
    expect(summary(insert('Intro\n##   Spaced  heading '))).toBe('Spaced heading')
    expect(summary(insert('Words only'))).toBe('Words only')
    // A heading mark with no words after it is not a heading, and a heading does not start across a blank line.
    expect(summary(insert('Words\n##  '))).toBe('Words')
    expect(summary(insert('Words\n\n#\nMore'))).toBe('Words More')
  })
})
