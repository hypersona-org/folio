import { describe, expect, it } from 'vitest'
import { mergeDecks } from './merge'

const deck = (...slides: string[]) => `---\nmarp: true\ntitle: Plan\n---\n\n${slides.join('\n\n---\n\n')}\n`

describe('mergeDecks', () => {
  const base = deck('# Plan', '## One\n\n- a\n- b', '## Two')

  it('gives the deck back as it is when one side changed nothing', () => {
    const other = deck('# Plan', '## One\n\n- a\n- b\n- c', '## Two')
    expect(mergeDecks(base, base, other)).toEqual({ text: other, clashed: false })
    expect(mergeDecks(base, other, base)).toEqual({ text: other, clashed: false })
  })

  it('takes changes of other slides, and of other blocks on the same slide', () => {
    const mine = deck('# Plan', '## One, typed on\n\n- a\n- b', '## Two')
    const theirs = deck('# The plan', '## One\n\n- a\n- b\n- c', '## Two\n\nWords')
    expect(mergeDecks(base, mine, theirs)).toEqual({ text: deck('# The plan', '## One, typed on\n\n- a\n- b\n- c', '## Two\n\nWords'), clashed: false })
  })

  it('keeps a slide that each side added apart', () => {
    const mine = deck('# Plan', '## One\n\n- a\n- b', '## Mine\n\nApples', '## Two')
    const theirs = deck('# Plan', '## One\n\n- a\n- b', '## Theirs\n\nPears', '## Two')
    expect(mergeDecks(base, mine, theirs)).toEqual({ text: deck('# Plan', '## One\n\n- a\n- b', '## Mine\n\nApples', '## Theirs\n\nPears', '## Two'), clashed: false })
  })

  it('keeps the text of this device where both changed the same, and tells it', () => {
    const mine = deck('# Plan A', '## One\n\n- a\n- b', '## Two')
    const theirs = deck('# Plan B', '## One\n\n- a\n- b', '## Two')
    expect(mergeDecks(base, mine, theirs)).toEqual({ text: mine, clashed: true })
  })

  it('leaves a slide out that was deleted here while another app changed it, and tells it', () => {
    const mine = deck('# Plan', '## Two')
    const theirs = deck('# Plan', '## One\n\n- a\n- b\n- c', '## Two')
    expect(mergeDecks(base, mine, theirs)).toEqual({ text: mine, clashed: true })
  })

  describe('with a slide that was moved', () => {
    const slides = ['# Plan', '## One\n\n- a\n- b', '## Two\n\nWords of two', '## Three\n\nWords of three'] as const
    const [plan, one, two, three] = slides
    const four = deck(...slides)
    const typed = '## One\n\n- an a\n- b'

    it('keeps one of it, where it was put, with the words of the other side', () => {
      const moved = deck(plan, two, three, one)
      const both = { text: deck(plan, two, three, typed), clashed: false }
      expect(mergeDecks(four, deck(plan, typed, two, three), moved)).toEqual(both)
      expect(mergeDecks(four, moved, deck(plan, typed, two, three))).toEqual(both)
    })

    it('knows it when its words changed as well', () => {
      const words = '## Three\n\nMy words of three'
      expect(mergeDecks(four, deck(words, plan, one, two), deck(plan, typed, two, `${three}\n\nAnd more`)))
        .toEqual({ text: deck(`${words}\n\nAnd more`, plan, typed, two), clashed: false })
    })

    it('puts it where this device put it when both moved it, and a move of another slide stays', () => {
      expect(mergeDecks(four, deck(plan, two, three, one), deck(one, plan, two, three)).text).toBe(deck(plan, two, three, one))
      expect(mergeDecks(four, deck(one, plan, two, three), deck(plan, one, three, two)).text).toBe(deck(one, plan, three, two))
    })

    it('puts a slide that was added after it there too', () => {
      expect(mergeDecks(four, deck(plan, two, three, one), deck(plan, one, '## New\n\nApples', two, three)).text).toBe(deck(plan, two, three, one, '## New\n\nApples'))
    })
  })

  it('keeps one of a slide both added in the same place, with the words of both', () => {
    const mine = deck('# Plan', '## One\n\n- a\n- b', '## New slide', '## Two')
    expect(mergeDecks(base, mine, mine.replace('# Plan', '# The plan'))).toEqual({ text: mine.replace('# Plan', '# The plan'), clashed: false })
    expect(mergeDecks(base, mine.replace('New slide', 'New slide\n\nPears'), mine).text).toBe(mine.replace('New slide', 'New slide\n\nPears'))
  })

  it('keeps a slide when each side took out what the other left', () => {
    expect(mergeDecks('# A\n\n---\n\n# B\n', '# A\n', '# B\n')).toEqual({ text: '# A\n', clashed: true })
  })

  it('takes a look another app chose, and keeps the one chosen here', () => {
    const night = base.replace('marp: true', 'marp: true\ntheme: night')
    const clay = base.replace('marp: true', 'marp: true\ntheme: clay')
    const mine = base.replace('## Two', '## Two, typed on')
    expect(mergeDecks(base, mine, night)).toEqual({ text: night.replace('## Two', '## Two, typed on'), clashed: false })
    expect(mergeDecks(base, clay, night)).toEqual({ text: clay, clashed: true })
  })

  it('leaves the empty lines of each slide as they were', () => {
    const loose = base.replace('- b\n', '- b\n\n\n').replace(/## Two\n$/, '## Two\n\n')
    expect(mergeDecks(loose, loose.replace('- a', '- an a'), loose.replace('# Plan', '# The plan').replace('- b', '- a b')).text)
      .toBe(loose.replace('- a', '- an a').replace('# Plan', '# The plan').replace('- b', '- a b'))
  })

  it('merges decks without front matter', () => {
    expect(mergeDecks('# A\n\n---\n\n# B\n', '# A1\n\n---\n\n# B\n', '# New\n\n---\n\n# A\n\n---\n\n# B2\n').text).toBe('# New\n\n---\n\n# A1\n\n---\n\n# B2\n')
  })
})
