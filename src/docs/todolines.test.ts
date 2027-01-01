import { describe, expect, it } from 'vitest'
import { lineChanges, lineTodos, linkedLine, linkText, todoLines } from './todolines'

const BASE = 'https://hypersona.test'
const isTodo = (href: string) => href.startsWith(`${BASE}/`) && !href.endsWith('#anna')
const garlic = `${BASE}/p/1/r/garlic`
const potatoes = `${BASE}/p/1/r/potatoes`

describe('to-do lines in a page', () => {
  it('reads plain and linked task lines, ticked or not, and skips code blocks', () => {
    const markdown = [
      '## Beds',
      `- [ ] [Plant the garlic](${garlic})`,
      `- [x] [Order seed potatoes](${potatoes})`,
      '- [ ] Clear the gutter on the shed',
      '- a plain bullet',
      '```',
      '- [ ] not a line in a code block',
      '```',
      `* [X] [Call Anna](${BASE}/p/1/r/people#anna)`,
    ].join('\n')
    expect(todoLines(markdown, isTodo)).toEqual([
      { line: 1, checked: false, text: 'Plant the garlic', iri: garlic },
      { line: 2, checked: true, text: 'Order seed potatoes', iri: potatoes },
      { line: 3, checked: false, text: 'Clear the gutter on the shed' },
      { line: 8, checked: true, text: `[Call Anna](${BASE}/p/1/r/people#anna)` },
    ])
    expect(lineTodos(markdown, isTodo)).toEqual([garlic, potatoes])
  })

  it('keeps a line with its to-do while its text is half renamed, and reads escaped brackets', () => {
    expect(todoLines(`- [ ] [Plant the](${garlic}) garlic now`, isTodo)).toEqual([{ line: 0, checked: false, text: 'Plant the garlic now', iri: garlic }])
    expect(todoLines(`- [ ] [Buy ${linkText('[two]')} barrels](${garlic})`, isTodo)[0]!.text).toBe('Buy [two] barrels')
    expect(linkText('a [b] \\ c')).toBe('a \\[b\\] \\\\ c')
  })

  it('says what the person changed: a new name or tick, a line gone, a line back', () => {
    const before = `- [ ] [Plant the garlic](${garlic})\n- [ ] [Order seed potatoes](${potatoes})\n`
    expect(lineChanges(before, `- [x] [Plant garlic](${garlic})\n`, isTodo)).toEqual({
      changed: [{ iri: garlic, text: 'Plant garlic', checked: true }],
      removed: [{ iri: potatoes, text: 'Order seed potatoes' }],
      added: [],
    })
    expect(lineChanges(`- [ ] [Plant the garlic](${garlic})\n`, before, isTodo)).toEqual({ changed: [], removed: [], added: [potatoes] })
    // A line moved elsewhere in the page is the same line.
    expect(lineChanges(before, `Intro\n\n- [ ] [Order seed potatoes](${potatoes})\n- [ ] [Plant the garlic](${garlic})\n`, isTodo)).toEqual({ changed: [], removed: [], added: [] })
  })
})

describe('linking a line on a page that is not open', () => {
  it('links the first line that says it and has no to-do yet', () => {
    const page = `- [ ] [Buy string](${garlic})\n\n\`\`\`\n- [ ] Buy string\n\`\`\`\n\n  * [x] Buy string  \n* [ ] Buy string\n`
    expect(linkedLine(page, 'Buy string', potatoes, isTodo)).toBe(page.replace('  * [x] Buy string  ', `  * [x] [Buy string](${potatoes})`))
    expect(linkedLine('- [ ] Buy \\[two] barrels', 'Buy [two] barrels', garlic, isTodo)).toBe(`- [ ] [Buy \\[two] barrels](${garlic})`)
    expect(linkedLine('Buy string', 'Buy string', garlic, isTodo)).toBeUndefined()
  })
})

describe('task line edge cases', () => {
  it('reads a task whose text is empty or padded', () => {
    expect(todoLines('- [ ]   Padded  ', () => false)).toEqual([{ line: 0, checked: false, text: 'Padded' }])
    expect(todoLines('- [x] ', () => false)).toEqual([{ line: 0, checked: true, text: '' }])
  })
})
