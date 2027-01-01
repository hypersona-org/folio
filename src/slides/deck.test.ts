import { describe, expect, it } from 'vitest'
import { Marp } from '@marp-team/marp-core'
import { addSlideAfter, appendToSlide, linkAddresses, mediaMarkdown, parseDeck, plainText, setNotes, slideAt, starterDeck, wordsOf } from './deck'

const DECK = `---
marp: true
theme: folio
paginate: true
title: Allotment season 2027
footer: Allotment season 2027
author: Claude
---

<!-- _class: cover -->

# Allotment season 2027

---

###### 2 · The plan

## Three beds this season

- Bed 1: garlic, in since October
- Bed 2: seed potatoes, order by 26 Nov

![Frost on the beds w:420](https://app.example/p/p1/r/photo)

<!-- Start with the garlic, it is the good news. -->

---

## What it costs

\`\`\`
---
not a slide break inside code
\`\`\`

Total
-----

[seed-order.pdf](https://app.example/p/p1/r/pdf)
`

function marpCount(markdown: string): number {
  return new Marp({ html: false }).render(markdown).comments.length
}

describe('a deck', () => {
  it('splits slides where Marp does, not inside code or under a setext heading', () => {
    const deck = parseDeck(DECK)
    expect(deck.slides).toHaveLength(3)
    expect(deck.slides).toHaveLength(marpCount(DECK))
    expect(parseDeck(starterDeck('Garden')).slides).toHaveLength(marpCount(starterDeck('Garden')))
  })

  it('splits slides where Marp does, whatever stands above a line of dashes', () => {
    const lines = ['', '', 'words', '- a point', '1. one', '> quoted', '# Heading', '---', '***', '===', '--', '<!-- a note -->', '<!-- opened', 'closed -->', 'words <!-- opened', '```', '<!-- _class: cover -->']
    let seed = 7
    const any = (below: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
      return Math.floor(seed / 65_536) % below
    }
    const marp = new Marp({ html: false })
    for (let i = 0; i < 400; i++) {
      const text = `# Start\n\n${Array.from({ length: 2 + any(7) }, () => lines[any(lines.length)]).join('\n')}\n`
      expect(parseDeck(text).slides.length, JSON.stringify(text)).toBe(marp.markdown.parse(text, {}).filter((each: { type: string }) => each.type === 'marpit_slide_open').length)
    }
  })

  it('reads titles, kickers, notes and media', () => {
    const deck = parseDeck(DECK)
    expect(deck.title).toBe('Allotment season 2027')
    expect(deck.footer).toBe('Allotment season 2027')
    expect(deck.slides.map(s => s.title)).toEqual(['Allotment season 2027', 'Three beds this season', 'What it costs'])
    expect(deck.slides[1]!.kicker).toBe('2 · The plan')
    expect(deck.slides[0]!.notes).toBe('')
    expect(deck.slides[1]!.notes).toBe('Start with the garlic, it is the good news.')
    expect(deck.slides[1]!.media).toEqual(['https://app.example/p/p1/r/photo'])
    expect(deck.slides[2]!.media).toEqual(['https://app.example/p/p1/r/pdf'])
  })

  it('changes one slide\'s notes and leaves the rest of the text as it was', () => {
    const changed = setNotes(DECK, 1, 'Ask Anna about the fence.')
    expect(parseDeck(changed).slides[1]!.notes).toBe('Ask Anna about the fence.')
    expect(changed.replace('Ask Anna about the fence.', 'Start with the garlic, it is the good news.')).toBe(DECK)
    const added = setNotes(DECK, 2, 'Say the total last.')
    expect(parseDeck(added).slides[2]!.notes).toBe('Say the total last.')
    expect(parseDeck(added).slides).toHaveLength(3)
    const removed = setNotes(DECK, 1, '')
    expect(parseDeck(removed).slides[1]!.notes).toBe('')
    expect(removed).not.toContain('Start with the garlic')
  })

  it('keeps every line of the notes in the notes, also one that would part slides', () => {
    for (const notes of ['Ask Ann first\n---\nthen the price', 'Ask Ann\n\n---\n\nthen', '***', '```\nrun it\n---', '# Not a slide']) {
      const changed = setNotes(DECK, 1, notes)
      expect(parseDeck(changed).slides.map(s => s.notes)).toEqual(parseDeck(DECK).slides.map((s, i) => i === 1 ? notes : s.notes))
      expect(marpCount(changed)).toBe(3)
      expect(setNotes(changed, 1, 'Short')).toBe(setNotes(DECK, 1, 'Short'))
    }
  })

  it('puts notes of more lines on their own when the note stood among the words, where the room would read them', () => {
    const said = 'Ask Ann\n\nthen the price'
    expect(setNotes('## Two\n\nWords <!-- old -->\n', 0, said)).toBe(`## Two\n\nWords \n\n<!-- ${said} -->\n`)
    expect(setNotes('## Two\n\n- a\n<!-- old -->\n\nMore\n', 0, said)).toBe(`## Two\n\n- a\n\nMore\n\n<!-- ${said} -->\n`)
    expect(setNotes('## Two\n\nWords <!-- old -->\n', 0, 'Ask Ann')).toBe('## Two\n\nWords <!-- Ask Ann -->\n')
    expect(setNotes('## Two\n<!-- old -->\n\nWords\n', 0, said)).toBe(`## Two\n<!-- ${said} -->\n\nWords\n`)
  })

  it('keeps notes inside one comment, whatever the person types', () => {
    const changed = setNotes(DECK, 1, 'a --> b <!-- c')
    expect(parseDeck(changed).slides).toHaveLength(3)
    expect(parseDeck(changed).slides[1]!.notes).not.toContain('-->')
  })

  it('adds media before the slide\'s notes', () => {
    const line = mediaMarkdown('video', 'https://app.example/p/p1/r/walk', 'plot-walk.mp4', 'A walk round the plot')
    expect(line).toBe('![video A walk round the plot](https://app.example/p/p1/r/walk)')
    const changed = appendToSlide(DECK, 1, line)
    const slide = parseDeck(changed).slides[1]!
    expect(slide.media).toContain('https://app.example/p/p1/r/walk')
    expect(slide.text.indexOf(line)).toBeLessThan(slide.text.indexOf('<!-- Start'))
    expect(parseDeck(changed).slides).toHaveLength(3)
  })

  it('writes alt text and size for a picture, and a link for a file', () => {
    expect(mediaMarkdown('image', 'https://a/r/1', 'x.jpg', 'Frost [on] the beds')).toBe('![Frost  on  the beds w:420](https://a/r/1)')
    expect(mediaMarkdown('file', 'https://a/r/2', 'seed-order.pdf')).toBe('[seed-order.pdf](https://a/r/2)')
  })

  it('finds the slide under a cursor', () => {
    const deck = parseDeck(DECK)
    expect(slideAt(deck, DECK.indexOf('Bed 2'))).toBe(1)
    expect(slideAt(deck, DECK.length)).toBe(2)
    expect(slideAt(deck, 0)).toBe(0)
  })
})

describe('reading a slide without backtracking patterns', () => {
  it('finds link and picture addresses, bracketed or with a title, and skips what is no link', () => {
    expect(linkAddresses('![a](https://x/p) and [b]( <https://x/q> "Seeds" ) or [c](https://x/r "t")')).toEqual(['https://x/p', 'https://x/q', 'https://x/r'])
    expect(linkAddresses('[a] (https://x/p) [b](no space) [c](<>) [d](')).toEqual(['<'])
    expect(linkAddresses('[[[[[[ [x](https://x/s)')).toEqual(['https://x/s'])
    expect(linkAddresses('[a](https://x/p "open)')).toEqual([])
  })

  it('reads a long run of [ or ( in time', () => {
    const started = performance.now()
    expect(linkAddresses('['.repeat(50_000))).toEqual([])
    expect(linkAddresses('[a](' + ' '.repeat(50_000))).toEqual([])
    expect(plainText('[' .repeat(50_000))).toBe('['.repeat(50_000))
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('reads a title as the slide shows it, with the signs that belong to a word', () => {
    expect(['max_row_count', '5 * 3 * 2', '_all_ of **it**, `now`', '\\*star\\*', 'a_b and _c_d_'].map(plainText))
      .toEqual(['max_row_count', '5 * 3 * 2', 'all of it, now', '*star*', 'a_b and c_d'])
  })

  it('keeps the dashes of a note, and lets nothing in it end the note', () => {
    expect(parseDeck(setNotes('# A\n', 0, 'run --fast, a -- b --> c')).slides[0]!.notes).toBe('run --fast, a -- b ––> c')
  })

  it('takes the closing # run off a heading, and skips a heading of only spaces', () => {
    const [slide] = parseDeck('#  \n###### Kicker ##\n## Beds #  \n').slides
    expect(slide!.kicker).toBe('Kicker')
    expect(slide!.title).toBe('Beds')
    expect(parseDeck('# #\n').slides[0]!.title).toBe('#')
  })

  it('reads the author from the front matter as it reads the title, with matching quotes taken off', () => {
    expect(parseDeck(DECK).author).toBe('Claude')
    expect(parseDeck('---\nauthor: "Anna Peeters"\n---\n\n# A\n').author).toBe('Anna Peeters')
    expect(parseDeck('---\nauthor:   \n---\n\n# A\n').author).toBeUndefined()
    expect(parseDeck('# A\n').author).toBeUndefined()
  })
})

describe('addSlideAfter', () => {
  const DECK = '---\nmarp: true\n---\n\n# One\n\n---\n\n## Two\n\n- a\n'
  it('adds an empty slide after the one given, and the deck reads one more slide there', () => {
    const next = addSlideAfter(DECK, 0)
    expect(parseDeck(next).slides.map(s => s.title)).toEqual(['One', 'New slide', 'Two'])
    expect(next.startsWith('---\nmarp: true\n---\n\n# One\n')).toBe(true)
  })

  it('adds one at the end after the last slide', () => {
    const next = addSlideAfter(DECK, 1)
    expect(parseDeck(next).slides.map(s => s.title)).toEqual(['One', 'Two', 'New slide'])
    expect(next).toContain('- a\n\n---\n\n## New slide\n')
  })
})

describe('the words of a deck, for Find', () => {
  it('are its slides and their notes, without the settings Marp reads', () => {
    const words = wordsOf(DECK)
    expect(words).toContain('Three beds this season')
    expect(words).toContain('Start with the garlic, it is the good news.')
    for (const setting of ['paginate', 'folio', 'cover', '<!--']) expect(words).not.toContain(setting)
  })
})
