/**
 * Typing on a slide: which characters of the deck a heading, a paragraph or a point on the slide was drawn from, and the
 * deck with other words there. The drawing carries the lines of each (`data-lines`, see `render.ts`). Only those lines
 * change, so everything else in the deck stays byte for byte as it was written.
 */

import { withoutClosing } from './deck'

export interface Words {
  kind: 'heading' | 'item' | 'text'
  /** The first line, counted from 0, and the line after the last one. */
  from: number
  to: number
  /** The words, a line break as `\n`, with Markdown's own signs such as `**` in them. */
  text: string
  /** What stands before the words on their first line: `## `, `- `, `> `. */
  lead: string
  /** The line under a heading written with one, `===`. */
  under?: string
}

const LEAD = /^((?:[ \t]*>[ \t]?)*[ \t]*)((?:(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$))*)(\[[ xX]\][ \t]+)?/
const QUOTES = /^(?:[ \t]*>[ \t]?)*[ \t]*/
const ATX = /^#{1,6}(?:[ \t]+|$)/
const UNDER = /^[ \t]*(?:=+|-+)[ \t]*$/

/** Words on one line, for a heading. */
const oneLine = (text: string) => text.includes('\n') ? text.split('\n').map(line => line.trim()).filter(line => line !== '').join(' ') : text

/** A line that Markdown would read as something other than words. */
const BLOCK = /^(?:#{1,6}(?:\s|$)|>|[-*+](?:\s|$)|(?:[-*_][ \t]*){3,}$|=+[ \t]*$|-+[ \t]*$|`{3}|~{3}|\||\d{1,9}[.)](?:\s|$))/

/** The line as it is kept: a sign that would start a block gets a `\` before it, and nothing starts a comment. */
function kept(line: string): string {
  const said = line.replace(/(^|[^\\])<!--/g, '$1\\<!--')
  if (!BLOCK.test(said)) return said
  return /^\d/.test(said) ? said.replace(/^(\d+)/, '$1\\') : `\\${said}`
}

/** The line as it is typed: without the `\` that only `kept` puts there. */
function typed(line: string): string {
  const bare = line.replace(/^\\/, '').replace(/^(\d+)\\([.)])/, '$1$2')
  const said = bare !== line && kept(bare) === line ? bare : line
  const open = said.replace(/\\<!--/g, '<!--')
  return kept(open) === line ? open : said
}

/** The words that lines `lines` (such as `8-9`) of the deck hold, or nothing where they hold no words to type on. */
export function wordsAt(markdown: string, lines: string | undefined, tag: string): Words | undefined {
  const [from = Number.NaN, to = Number.NaN] = (lines ?? '').split('-').map(Number)
  const all = markdown.split('\n').slice(from, to).map(line => line.replace(/\r$/, ''))
  if (all.length === 0 || !(from < to)) return undefined
  const heading = /^h[1-6]$/i.test(tag)
  const [, quotes = '', marker = '', box = ''] = LEAD.exec(all[0]!) ?? []
  const start = quotes + marker + box
  const first = all[0]!.slice(start.length)
  const rest = all.slice(1).map(line => line.replace(QUOTES, ''))
  if (heading) {
    const hashes = ATX.exec(first)?.[0]
    if (hashes !== undefined) {
      const text = withoutClosing(first.slice(hashes.length)).replace(/(^|\s)\\(#+)$/, '$1$2').replace(/\\<!--/g, '<!--')
      return { kind: 'heading', from, to, text, lead: start + (/\s$/.test(hashes) ? hashes : `${hashes} `) }
    }
    const under = rest.at(-1)
    if (under === undefined || !UNDER.test(under)) return undefined
    return { kind: 'heading', from, to, text: [first, ...rest.slice(0, -1)].map(line => line.trim()).join(' '), lead: start, under: all.at(-1)! }
  }
  const text = [first, ...rest].map(line => typed(line.trimEnd())).join('\n')
  // A picture, or a paragraph that is one link, such as a file: that is changed in the Markdown, not typed over.
  if (/!\[/.test(text) || /^\[[^\]]*\]\([^)]*\)$/.test(text.trim())) return undefined
  return { kind: marker === '' ? 'text' : 'item', from, to, text, lead: /\s$/.test(start) || marker === '' ? start : `${start} ` }
}

/** What a further line of the same words starts with: the quote signs again, and room for a point's own sign. */
function further(lead: string): string {
  const quotes = /^(?:[ \t]*>[ \t]?)*/.exec(lead)![0]
  return quotes + ' '.repeat(lead.length - quotes.length)
}

const spliced = (markdown: string, from: number, to: number, lines: readonly string[]) => {
  const all = markdown.split('\n')
  const end = all[from]?.endsWith('\r') === true ? '\r' : ''
  // The deck's last line has no line end of its own.
  const tail = to >= all.length && lines.length > 0 ? [...lines.slice(0, -1).map(line => line + end), lines.at(-1)!] : lines.map(line => line + end)
  all.splice(from, to - from, ...tail)
  return all.join('\n')
}

/** The deck with `text` in place of the words, and where they now are. */
export function setWords(markdown: string, words: Words, text: string): { markdown: string, words: Words } {
  const one = words.kind === 'heading' && words.under === undefined
  const said = words.kind === 'heading' ? [oneLine(text)] : text.split('\n').map(line => line.trim()).filter((line, i) => line !== '' || i === 0)
  const lines = said.map((line, i) => {
    const safe = one ? line.replace(/<!--/g, '\\<!--').replace(/(^|\s)(#+\s*)$/, '$1\\$2') : kept(line)
    return (i === 0 ? words.lead : further(words.lead)) + safe
  })
  if (words.under !== undefined) lines.push(words.under)
  const next = spliced(markdown, words.from, words.to, lines)
  return { markdown: next, words: { ...words, to: words.from + lines.length, text } }
}

/** The deck without these words, and without a second empty line where they stood. */
export function dropWords(markdown: string, words: Words): string {
  const all = markdown.split('\n')
  const empty = (line: string | undefined) => line !== undefined && line.trim() === ''
  const to = words.kind !== 'item' && empty(all[words.from - 1]) && empty(all[words.to]) ? words.to + 1 : words.to
  return spliced(markdown, words.from, to, [])
}

/** A new point after this one, with `text`, and where it is. */
export function nextItem(markdown: string, words: Words, text: string): { markdown: string, words: Words } {
  const lead = words.lead
    .replace(/(\d{1,9})([.)][ \t]*)(\[[ xX]\][ \t]+)?$/, (_, n: string, sign: string, box = '') => `${Number(n) + 1}${sign}${box}`)
    .replace(/\[[xX]\]([ \t]+)$/, '[ ]$1')
  const next = { ...words, from: words.to, to: words.to + 1, lead, text }
  return { markdown: spliced(markdown, words.to, words.to, [lead + kept(text)]), words: next }
}
