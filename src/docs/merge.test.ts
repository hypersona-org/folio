import { describe, expect, it } from 'vitest'
import { blocksOf, hasWords, joined, merge, unseen, withOthers } from './merge'

const page = (...blocks: string[]) => `${blocks.join('\n\n')}\n`
const BASE = page('# Beds', 'The shed roof waits.', 'Buy string.', 'Call Jonas.')

describe('the blocks of a page', () => {
  it('takes each list item, table, callout and code block as one, and writes the page back as it was', () => {
    const text = page('# Beds', '- [ ] One\n- [x] Two\n  - Under two\n\n  More of it', '| a | b |\n| - | - |\n| 1 | 2 |', '> [!NOTE]\n> Mind the frost.\n>\n> Twice.', '```sh\nls\n\n- not an item\n```', 'Last.')
    expect(blocksOf(text).map(block => block.text)).toEqual([
      '# Beds', '- [ ] One', '- [x] Two', '  - Under two\n\n  More of it', '| a | b |\n| - | - |\n| 1 | 2 |', '> [!NOTE]\n> Mind the frost.\n>\n> Twice.', '```sh\nls\n\n- not an item\n```', 'Last.',
    ])
    expect(merge(text, text, text)).toEqual({ text, clashes: [] })
  })
})

describe('merging two versions of a page', () => {
  it('takes what only one side changed, whichever side it is', () => {
    const mine = BASE.replace('Buy string.', 'Buy green string.')
    const theirs = BASE.replace('The shed roof waits.', 'The shed roof is done.')
    const both = page('# Beds', 'The shed roof is done.', 'Buy green string.', 'Call Jonas.')
    expect(merge(BASE, mine, theirs)).toEqual({ text: both, clashes: [] })
    expect(merge(BASE, theirs, mine)).toEqual({ text: both, clashes: [] })
    expect(merge(BASE, BASE, theirs).text).toBe(theirs)
    expect(merge(BASE, mine, BASE).text).toBe(mine)
  })

  it('keeps a new block under one that the other side changed', () => {
    const mine = page('# Beds', 'The shed roof waits.', 'Buy string.', 'And canes, twelve of them.', 'Call Jonas.')
    const theirs = BASE.replace('Buy string.', 'Buy string at the market.')
    expect(merge(BASE, mine, theirs)).toEqual({ text: page('# Beds', 'The shed roof waits.', 'Buy string at the market.', 'And canes, twelve of them.', 'Call Jonas.'), clashes: [] })
  })

  it('keeps what both added in one place, once where it is the same', () => {
    const mine = page('# Beds', 'Mine.', 'Same.')
    const theirs = page('# Beds', 'Other.', 'Same.')
    const { text, clashes } = merge(page('# Beds'), mine, theirs)
    expect(clashes).toEqual([])
    expect(blocksOf(text).map(block => block.text).sort()).toEqual(['# Beds', 'Mine.', 'Other.', 'Same.'])
  })

  it('merges a list item by item', () => {
    const list = '- [ ] One\n- [ ] Two\n- [ ] Three\n'
    expect(merge(list, list.replace('[ ] One', '[x] One'), list.replace('[ ] Three', '[x] Three\n- [ ] Four'))).toEqual({ text: '- [x] One\n- [ ] Two\n- [x] Three\n- [ ] Four\n', clashes: [] })
  })

  it('keeps this device\'s block where both changed it, and answers the other', () => {
    const mine = BASE.replace('Buy string.', 'Buy string and canes.')
    const merged = merge(BASE, mine, BASE.replace('Buy string.', 'Buy wire.'))
    expect(merged).toEqual({ text: mine, clashes: [{ after: 2, gone: false, theirs: 'Buy wire.', was: 'Buy string.' }] })
    expect(withOthers(merged.text, { page: merged.text, clashes: merged.clashes })).toBe(page('# Beds', 'The shed roof waits.', 'Buy string and canes.', 'Buy wire.', 'Call Jonas.'))
  })

  it('takes no clash for the same change on both sides', () => {
    const both = BASE.replace('Buy string.', 'Buy wire.')
    expect(merge(BASE, both, both)).toEqual({ text: both, clashes: [] })
  })

  it('offers what the other side made of a block that was taken out here, and keeps a block changed here that was taken out there', () => {
    const without = page('# Beds', 'The shed roof waits.', 'Call Jonas.')
    const changed = BASE.replace('Buy string.', 'Buy string and canes.')
    expect(merge(BASE, without, changed)).toEqual({ text: without, clashes: [{ after: 1, gone: true, theirs: 'Buy string and canes.', was: 'Buy string.' }] })
    expect(merge(BASE, changed, without)).toEqual({ text: changed, clashes: [] })
    expect(merge(BASE, without, BASE).text).toBe(without)
  })

  it('puts the other version under its block when the person typed on in it, moved on, or took it out', () => {
    const offer = { page: page('One.', 'Buy string.', 'Three.'), clashes: [{ after: 1, gone: false, theirs: 'Buy wire.' }] }
    expect(withOthers(page('One.', 'Buy string and canes of bamboo.', 'Three.'), offer)).toBe(page('One.', 'Buy string and canes of bamboo.', 'Buy wire.', 'Three.'))
    expect(withOthers(page('New.', 'One.', 'Buy string.', 'Three.'), offer)).toBe(page('New.', 'One.', 'Buy string.', 'Buy wire.', 'Three.'))
    expect(withOthers(page('One.', 'Three.'), offer)).toBe(page('One.', 'Buy wire.', 'Three.'))
    expect(withOthers('A.\n', { page: 'A.\n', clashes: [{ after: -1, gone: true, theirs: 'B.' }] })).toBe('B.\n\nA.\n')
  })

  it('offers of one block only the newest version, and keeps one that was not made from it', () => {
    const at = (theirs: string, was: string, after = 1) => ({ page: page('One.', 'Buy string and canes.'), clashes: [{ after, gone: false, theirs, was }] })
    const texts = (offer: { clashes: { theirs: string }[] }) => offer.clashes.map(clash => clash.theirs)
    expect(joined(undefined, at('Buy wire.', 'Buy string.'))).toEqual(at('Buy wire.', 'Buy string.'))
    expect(texts(joined(at('Buy wire and.', 'Buy string.'), at('Tape, three rolls.', 'Buy wire and.')))).toEqual(['Tape, three rolls.'])
    expect(texts(joined(at('Buy wire at the market.', 'Buy string.'), at('Buy wire and pegs.', 'Buy string and canes.')))).toEqual(['Buy wire at the market.', 'Buy wire and pegs.'])
  })

  it('leaves an earlier version out when the later one at the same place holds all its words', () => {
    const at = (theirs: string, was: string, after = 1) => ({ page: page('One.', 'Buy string and canes.'), clashes: [{ after, gone: false, theirs, was }] })
    const kept = (earlier: string, later: string, after = 1) => joined(at(earlier, 'Buy string.'), at(later, 'Buy string and canes.', after)).clashes.map(clash => clash.theirs)
    expect(kept('Buy wire and.', 'Buy wire and two rolls of tape.')).toEqual(['Buy wire and two rolls of tape.'])
    expect(kept('Buy wire and tape.', 'Buy tape and wire.')).toEqual(['Buy wire and tape.', 'Buy tape and wire.'])
    expect(kept('Buy 5 rolls.', 'Buy 50 rolls.')).toEqual(['Buy 5 rolls.', 'Buy 50 rolls.'])
    expect(kept('Buy wire.', 'Buy wire and tape.', 0)).toEqual(['Buy wire.', 'Buy wire and tape.'])
  })

  it('offers both when two blocks below each other were taken out here and changed elsewhere, one after the other', () => {
    const base = page('The shed roof waits.', 'Buy string.', 'Call Jonas.', 'All of it before March.')
    const mine = page('The shed roof waits.', 'All of it before March.')
    const first = base.replace('Buy string.', 'Buy string and the green wire.')
    const second = first.replace('Call Jonas.', 'Call Jonas and the shop.')
    const one = merge(base, mine, first)
    const two = merge(first, one.text, second)
    const offer = joined({ page: one.text, clashes: one.clashes }, { page: two.text, clashes: two.clashes })
    expect(withOthers(two.text, offer)).toBe(second)
  })

  it('merges a long page that was rewritten as a whole in well under a second', () => {
    const long = (who: string) => page(...Array.from({ length: 400 }, (_, i) => `${who} line ${i} says what has to be done in bed ${i % 17} before the frost comes.`))
    const began = performance.now()
    merge(long('The first'), long('My own'), long('Another'))
    expect(performance.now() - began).toBeLessThan(3000)
  }, 10000)

  it('keeps both sides when the text they started from is not known', () => {
    const mine = BASE.replace('Buy string.', 'Buy string and canes.')
    const theirs = BASE.replace('Call Jonas.', 'Call Jonas.\n\nWater the beans.')
    const { text, clashes } = merge(undefined, mine, theirs)
    expect(text).toContain('Buy string and canes.')
    expect(text).toContain('Water the beans.')
    expect(clashes.length + text.split('Buy string.').length - 1).toBe(1)
  })

  it('never loses a word: every block a side wrote is in the page or in a clash (random pages)', () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let round = 0; round < 400; round++) {
      const base = Array.from({ length: random(7) }, (_, i) => `Line ${i} ${'abcdef'[random(6)]}.`)
      const edit = (who: string) => base.flatMap((line, i) => {
        const what = random(6)
        return what === 0 ? [] : what === 1 ? [`${line} ${who}${i}`] : what === 2 ? [line, `New from ${who}${i}`] : [line]
      })
      const mine = edit('m')
      const theirs = edit('t')
      const { text, clashes } = merge(page(...base), page(...mine), page(...theirs))
      const blocks = blocksOf(text).map(block => block.text)
      for (const line of mine) if (!base.includes(line)) expect(blocks, `round ${round}`).toContain(line)
      for (const line of theirs) if (!base.includes(line)) expect([...blocks, ...clashes.map(clash => clash.theirs)], `round ${round}`).toContain(line)
    }
  })
})

describe('words typed just before a page was left', () => {
  const typed = BASE.replace('Buy string.', 'Buy string and canes.')

  it('are there when the page says them, also changed on or linked since', () => {
    expect(hasWords(typed, [BASE], typed)).toBe(true)
    expect(hasWords(BASE, [BASE], typed)).toBe(false)
    expect(hasWords(typed, [BASE, typed], typed.replace('canes', 'canes, twelve'))).toBe(false)
    expect(unseen(BASE, BASE.replace('Buy string.', 'Buy string and canes on Friday.'), typed)).toEqual([])
    expect(unseen(BASE, BASE.replace('Buy string.', 'Buy string.\n\n- [ ] [Get canes](https://hypersona.example/r/1)'), BASE.replace('Buy string.', 'Buy string.\n\n- [ ] Get canes'))).toEqual([])
  })

  it('are offered at their place when the page changed and does not say them', () => {
    const now = BASE.replace('Call Jonas.', 'Call Jonas on Friday.')
    expect(withOthers(now, { page: now, clashes: unseen(BASE, now, typed) })).toBe(now.replace('Buy string.', 'Buy string.\n\nBuy string and canes.'))
    // A new short line is not there because an old one happens to have its words.
    expect(unseen(BASE, now, `String\n\n${BASE}`)).toEqual([{ after: -1, gone: true, theirs: 'String' }])
    // Its paragraph was taken out: it goes after the one above.
    const less = BASE.replace('Buy string.\n\n', '')
    expect(withOthers(less, { page: less, clashes: unseen(BASE, less, typed) })).toBe(typed)
  })
})
