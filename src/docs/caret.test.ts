import { describe, expect, it } from 'vitest'
import { Schema } from '@milkdown/kit/prose/model'
import { linkAt } from './caret'

// The link mark as Milkdown's commonmark preset defines it since 7.24: not inclusive.
const schema = new Schema({
  nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} },
  marks: { link: { attrs: { href: {} }, inclusive: false } },
})
const link = schema.marks.link!
const doc = schema.node('doc', null, [schema.node('paragraph', null, [
  schema.text('See '),
  schema.text('beds', [link.create({ href: 'https://rhs.org.uk/beds' })]),
  schema.text(' now'),
])])
// Positions: 1 is the start of the paragraph, "See " ends at 5, "beds" runs from 5 to 9.
const href = (pos: number) => linkAt(doc.resolve(pos), link)?.attrs.href as string | undefined

describe('linkAt', () => {
  it('finds the link with the caret inside it', () => {
    expect(href(7)).toBe('https://rhs.org.uk/beds')
  })

  it('finds the link with the caret right after its last character', () => {
    expect(doc.resolve(9).marks()).toEqual([])
    expect(href(9)).toBe('https://rhs.org.uk/beds')
  })

  it('finds no link before it or further on', () => {
    expect(href(5)).toBeUndefined()
    expect(href(3)).toBeUndefined()
    expect(href(11)).toBeUndefined()
  })
})
