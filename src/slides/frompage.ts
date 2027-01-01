import { plainLine } from '../docs/plain'
import { commentBody, isDirective, parseDeck, withoutClosing } from './deck'
import type { ThemeKey } from './templates'
import { kept } from './words'

/**
 * Slides from a page (round v326, screen 5.1): every heading becomes a slide, with the list under it or its first
 * sentence. The rest of the text goes into the speaker notes, so nothing of the page is lost and a slide stays short.
 * The page itself does not change.
 */

/** As many lines as a slide shows well. The others go to the notes. */
const LINES = 6

const HEADING = /^ {0,3}#{1,3}[ \t](.*)$/
const ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t](.*)$/
const BOX = /^\[[ xX]\][ \t]/
const QUOTE = /^ {0,3}>[ \t]?(.*)$/
const RULE = /^ {0,3}(?:[-*_][ \t]*){3,}$/
const FENCE = /^ {0,3}(`{3,}|~{3,})/

interface Part {
  title: string
  items: string[]
  quote: string[]
  words: string[]
  /** The lines of blocks of code. A slide does not show them: they go to the notes as they are. */
  code: string[]
}

/** A line of the page as the words a reader sees, without what only Docs draws, such as a live block. */
function wordsOf(line: string): string {
  return plainLine(line.replace(/^ {0,3}#{4,6}[ \t]/, '').replace(/\[[^[\]]*\]\([^"()]*"folio:[^()]*\)/g, '').replace(/<br\s*\/?>/gi, ' '))
}

function partsOf(title: string, page: string): Part[] {
  const parts: Part[] = [{ title, items: [], quote: [], words: [], code: [] }]
  let fence: string | undefined
  for (const line of page.split(/\r?\n/)) {
    const part = parts.at(-1)!
    const mark = FENCE.exec(line)?.[1]
    if (mark !== undefined) {
      if (fence === undefined) fence = mark
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = undefined
      continue
    }
    if (fence !== undefined) {
      if (line.trim() !== '') part.code.push(line)
      continue
    }
    if (RULE.test(line)) continue
    const heading = HEADING.exec(line)?.[1]
    if (heading !== undefined) {
      const name = wordsOf(withoutClosing(heading))
      if (name !== '') parts.push({ title: name, items: [], quote: [], words: [], code: [] })
      continue
    }
    const item = ITEM.exec(line)?.[1]
    const quote = QUOTE.exec(line)?.[1]
    if (item !== undefined) part.items.push(wordsOf(item.trimStart().replace(BOX, '')))
    else if (quote !== undefined) part.quote.push(wordsOf(quote.replace(/^\[!\w+\]/, '')))
    else if (/^\s*\|/.test(line)) {
      const cells = line.split('|').map(wordsOf).filter(cell => cell !== '')
      if (cells.length > 0 && !cells.every(cell => /^:?-+:?$/.test(cell))) part.items.push(cells.join(', '))
    }
    else part.words.push(wordsOf(line))
  }
  for (const part of parts) {
    part.items = part.items.filter(line => line !== '')
    part.quote = part.quote.filter(line => line !== '')
    part.words = part.words.filter(line => line !== '')
  }
  return parts
}

/** Words as Markdown that says the same: signs in them that would mark the text, such as in `*a*`, are escaped. */
function marked(text: string): string {
  const safe = plainLine(text) === text ? text : text.replace(/[\\`*_~<>[\]&]/g, '\\$&')
  return safe.replace(/(^|[^\\])<!--/g, '$1\\<!--')
}

/** Words on a line of their own: nothing at its start makes it a point, a heading or a rule. */
const line = (text: string) => kept(marked(text))

/** Words as a title. Signs at its end do not close the heading. */
const heading = (text: string) => marked(text).replace(/(^|\s)(#+)$/, '$1\\$2')

function slideOf(part: Part, first: boolean): string {
  const note = (...texts: string[]) => {
    const said = commentBody([...texts, ...part.code].filter(text => text !== '').join('\n'))
    if (said === '') return ''
    // Marp would take a note such as “color: red” for a setting of the slide.
    return `\n\n<!-- ${isDirective(said) ? `${commentBody(part.title)}\n` : ''}${said} -->`
  }
  const said = part.words.join(' ')
  const sentence = /^.*?[.!?](?=\s|$)/s.exec(said)?.[0] ?? said
  const rest = said.slice(sentence.length).trim()
  if (first) return `<!-- _class: cover -->\n\n# ${heading(part.title)}${sentence === '' ? '' : `\n\n${line(sentence)}`}${note(rest, ...part.items, ...part.quote)}`
  const title = `## ${heading(part.title)}`
  if (part.items.length > 0) return `${title}\n\n${part.items.slice(0, LINES).map(item => `- ${line(item)}`).join('\n')}${note(said, ...part.items.slice(LINES), ...part.quote)}`
  if (part.quote.length > 0 && said === '') return `<!-- _class: quote -->\n\n> ${line(part.quote.join(' '))}\n\n${line(part.title)}${note()}`
  return `${title}${sentence === '' ? '' : `\n\n${line(sentence)}`}${note(rest, ...part.quote)}`
}

/** The slides a page makes, the first with its title. */
export function slidesOf(title: string, page: string): string[] {
  return partsOf(title.replace(/\s+/g, ' ').trim() || 'New page', page).map((part, i) => slideOf(part, i === 0))
}

/** A new deck from a page. Its name is that of its first slide. */
export function deckFromPage(title: string, page: string, theme: ThemeKey): string {
  return `---\nmarp: true\ntheme: ${theme}\npaginate: true\n---\n\n${slidesOf(title, page).join('\n\n---\n\n')}\n`
}

/** Adds a page's slides at the end of a deck. A deck that is one empty slide gets them instead of it. */
export function addPage(markdown: string, title: string, page: string): string {
  const { slides } = parseDeck(markdown)
  const only = slides.length === 1 ? slides[0]! : undefined
  const added = `${slidesOf(title, page).join('\n\n---\n\n')}\n`
  if (only !== undefined && only.title.replace(/^#+$/, '') === '') return `${markdown.slice(0, only.start).trimEnd()}\n\n${added}`.trimStart()
  return `${markdown.trimEnd()}\n\n---\n\n${added}`
}

/** A new deck of one slide that waits for its title. Its name is the title once it has one. */
export function blankDeck(title = '', theme: ThemeKey = 'paper'): string {
  return `---\nmarp: true\ntheme: ${theme}\npaginate: true\n---\n\n<!-- _class: cover -->\n\n# ${title.replace(/\s+/g, ' ').trim()}\n`
}
