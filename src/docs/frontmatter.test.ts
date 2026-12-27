import { describe, expect, it } from 'vitest'
import { markdownOf, parse, withFront } from './frontmatter'

describe('page front matter', () => {
  it('reads the title, icon and cover and leaves the Markdown', () => {
    const body = '---\ntitle: Garden plan\nicon: "🌱"\nimage: https://example.invalid/cover.png\n---\n# Beds\n'
    expect(parse(body)).toEqual({
      fields: { title: 'Garden plan', icon: '🌱', image: 'https://example.invalid/cover.png' },
      others: [],
      markdown: '# Beds\n',
    })
  })

  it('reads a file without front matter as Markdown only', () => {
    expect(parse('# Beds\n')).toEqual({ fields: {}, others: [], markdown: '# Beds\n' })
  })

  it('leaves a page that starts with a rule as it is', () => {
    const body = '---\nSome text under a rule\n\n---\nMore\n'
    expect(parse(body).markdown).toBe(body)
    expect(parse(body).fields).toEqual({})
  })

  it('leaves a page that starts with a divider as it is, also with a key: value line between two dividers (review of 27 Dec)', () => {
    for (const body of ['---\n\nAttendees: Anna, Bert\n\n---\n\nThis year\n', '---\n\n---\n\nThis year\n', '---\n---\nThis year\n']) {
      expect(parse(body)).toEqual({ fields: {}, others: [], markdown: body })
      expect(markdownOf(body)).toBe(body)
      // A rename keeps the dividers and the lines between them as Markdown, under a block of its own.
      expect(withFront(body, { title: 'New name' })).toBe(`---\ntitle: "New name"\n---\n${body}`)
    }
  })

  it('ends the block only at --- on a line of its own', () => {
    const body = '---\ntitle: Draft ---\nlang: nl\n---\nText\n'
    expect(parse(body)).toEqual({ fields: { title: 'Draft ---' }, others: ['lang: nl'], markdown: 'Text\n' })
  })

    it('writes the fields in quotes so a colon or a hash stays text', () => {
    const body = withFront('', { title: 'Plan: week #2', icon: '🌱' }, 'Text\n')
    expect(body).toBe('---\ntitle: "Plan: week #2"\nicon: "🌱"\n---\nText\n')
    expect(parse(body).fields).toEqual({ title: 'Plan: week #2', icon: '🌱' })
    expect(markdownOf(body)).toBe('Text\n')
  })

  it('keeps lines another app wrote and drops a field that is taken off', () => {
    const body = '---\ntitle: Old\nlang: nl\nimage: https://example.invalid/a.png\n---\nText'
    expect(withFront(body, { title: 'New' })).toBe('---\ntitle: "New"\nlang: nl\n---\nText')
  })

  it('writes the Markdown alone when nothing is set', () => {
    expect(withFront('---\ntitle: Old\n---\nText', {})).toBe('Text')
  })

  it('reads single quotes, plain values with a comment and a newline in a title as one line', () => {
    expect(parse("---\ntitle: 'It''s mine'\nicon: 🌱 # a seedling\n---\n").fields).toEqual({ title: 'It\'s mine', icon: '🌱' })
    expect(withFront('', { title: 'Two\nlines' }, '')).toBe('---\ntitle: "Two lines"\n---\n')
  })
})
