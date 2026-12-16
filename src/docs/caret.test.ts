import { describe, expect, it } from 'vitest'
import { Schema } from '@milkdown/kit/prose/model'
import { EditorState, TextSelection } from '@milkdown/kit/prose/state'
import { linkAt, selectionHas, selectionLink } from './caret'

// The link mark as Milkdown's commonmark preset defines it since 7.24: not inclusive. Strong stays inclusive.
const schema = new Schema({
  nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} },
  marks: { link: { attrs: { href: {} }, inclusive: false }, strong: {} },
})
const link = schema.marks.link!
const strong = schema.marks.strong!
const BEDS = 'https://rhs.org.uk/beds'
const doc = schema.node('doc', null, [schema.node('paragraph', null, [
  schema.text('See '),
  schema.text('beds', [link.create({ href: BEDS })]),
  schema.text(' now', [strong.create()]),
])])
// Positions: 1 is the start of the paragraph, "See " ends at 5, "beds" runs from 5 to 9, " now" from 9 to 13.
const href = (pos: number) => linkAt(doc.resolve(pos), link)?.attrs.href as string | undefined
const at = (from: number, to = from) => EditorState.create({ doc, selection: TextSelection.create(doc, from, to) })

describe('linkAt', () => {
  it('finds the link with the caret inside it', () => {
    expect(href(7)).toBe(BEDS)
  })

  it('finds the link with the caret right after its last character', () => {
    expect(doc.resolve(9).marks().some(mark => mark.type === link)).toBe(false)
    expect(href(9)).toBe(BEDS)
  })

  it('finds no link before it or further on', () => {
    expect(href(1)).toBeUndefined()
    expect(href(5)).toBeUndefined()
    expect(href(3)).toBeUndefined()
    expect(href(11)).toBeUndefined()
  })
})

describe('selectionHas', () => {
  it('counts a caret right after a link as in it', () => {
    expect(selectionHas(at(9), link)).toBe(true)
    expect(selectionHas(at(3), link)).toBe(false)
  })

  it('reads other marks at the caret as ProseMirror does', () => {
    expect(selectionHas(at(11), strong)).toBe(true)
    expect(selectionHas(at(3), strong)).toBe(false)
  })

  it('follows the marks stored for the next typing', () => {
    const state = at(9)
    expect(selectionHas(state.apply(state.tr.setStoredMarks([])), link)).toBe(false)
    expect(selectionHas(state.apply(state.tr.setStoredMarks([strong.create()])), strong)).toBe(true)
  })

  it('looks at the whole range of a selection', () => {
    expect(selectionHas(at(2, 7), link)).toBe(true)
    expect(selectionHas(at(1, 4), link)).toBe(false)
  })
})

describe('selectionLink', () => {
  it('gives the link a caret or a selection starts in', () => {
    expect(selectionLink(at(9))?.attrs.href).toBe(BEDS)
    expect(selectionLink(at(5, 9))?.attrs.href).toBe(BEDS)
    expect(selectionLink(at(1, 4))).toBeUndefined()
  })

  it('gives no link when the schema has none', () => {
    const plain = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} } })
    const page = plain.node('doc', null, [plain.node('paragraph', null, [plain.text('beds')])])
    expect(selectionLink(EditorState.create({ doc: page }))).toBeUndefined()
  })
})
