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
  /**
   * The comments in these lines, such as `<!-- ask Ann -->` or Marp's `<!-- fit -->`: those before the words, and the
   * others. They are not on the slide, so they are not in the field either, and they stay as they are.
   */
  before?: string
  after?: string
}

const LEAD = /^((?:[ \t]*>[ \t]?)*[ \t]*)((?:(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$))*)(\[[ xX]\][ \t]+)?/
const QUOTES = /^(?:[ \t]*>[ \t]?)*[ \t]*/
const ATX = /^#{1,6}(?:[ \t]+|$)/
const UNDER = /^[ \t]*(?:=+|-+)[ \t]*$/

/** Words on one line, for a heading. */
const oneLine = (text: string) => text.includes('\n') ? text.split('\n').map(line => line.trim()).filter(line => line !== '').join(' ') : text

/** A line that Markdown would read as something other than words. */
const BLOCK = /^(?:#{1,6}(?:\s|$)|>|[-*+](?:\s|$)|[-*_][-*_ \t]*$|=+[ \t]*$|\[[ xX]\]\s|\[[^\]]*\]:|`{3}|~{3}|\||\d{1,9}[.)](?:\s|$))/

const COMMENTS = /(?<!\\)<!--.*?-->/g

/**
 * The words without the comments in them. Undefined where the two cannot be told apart line by line: a comment over more
 * lines, or one that may be shown as code.
 */
function apart(text: string): Pick<Words, 'text' | 'before' | 'after'> | undefined {
  const comments = text.match(COMMENTS)
  const words = text.replace(COMMENTS, '\0')
  if (/(?<!\\)<!--/.test(words) || (comments !== null && text.includes('`'))) return undefined
  if (comments === null) return { text }
  // Those that come first, with only spaces between them.
  const first = [.../^[\0 \t]*/.exec(words)![0]].filter(sign => sign === '\0').length
  const [before, after] = [comments.slice(0, first), comments.slice(first)].map(each => each.join(' ')) as [string, string]
  const said = words.split('\n').map(line => line.split('\0').map(part => part.trim()).filter(part => part !== '').join(' ')).join('\n')
  return { text: said, ...(before !== '' && { before }), ...(after !== '' && { after }) }
}

/** The lines of the words with their comments. */
function around(lines: readonly string[], { before, after }: Words): string[] {
  return lines.map((line, i) => [i === 0 ? before : undefined, line, i === lines.length - 1 ? after : undefined].filter(each => each !== undefined && each !== '').join(' '))
}

/** The line as it is kept: a sign that would start a block gets a `\` before it, and nothing starts a comment. */
export function kept(line: string): string {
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
      const said = apart(first.slice(hashes.length))
      if (said === undefined) return undefined
      // Signs before a comment do not close the heading.
      const text = (said.after === undefined ? withoutClosing(said.text) : said.text).replace(/(^|\s)\\(#+)$/, '$1$2').replace(/\\<!--/g, '<!--')
      return { ...said, kind: 'heading', from, to, text, lead: start + (/\s$/.test(hashes) ? hashes : `${hashes} `) }
    }
    const under = rest.at(-1)
    if (under === undefined || !UNDER.test(under)) return undefined
    const said = apart([first, ...rest.slice(0, -1)].map(line => line.trim()).join(' '))
    return said && { ...said, kind: 'heading', from, to, lead: start, under: all.at(-1)! }
  }
  const said = apart([first, ...rest].join('\n'))
  if (said === undefined) return undefined
  const text = said.text.split('\n').map(line => typed(line.trimEnd())).join('\n')
  // A picture, or a paragraph that is one link, such as a file: that is changed in the Markdown, not typed over.
  if (/!\[/.test(text) || /^\[[^\]]*\]\([^)]*\)$/.test(text.trim())) return undefined
  return { ...said, kind: marker === '' ? 'text' : 'item', from, to, text, lead: /\s$/.test(start) || marker === '' ? start : `${start} ` }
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
export function setWords(markdown: string, old: Words, text: string): { markdown: string, words: Words } {
  // A heading without words cannot be written with a line under it: that line would part two slides.
  const { under, ...rest } = old
  const words = under === undefined || text.trim() !== '' ? old : { ...rest, lead: `${old.lead}${under.includes('=') ? '#' : '##'} ` }
  const one = words.kind === 'heading' && words.under === undefined
  const said = words.kind === 'heading' ? [under === undefined ? oneLine(text) : oneLine(text).trim()] : text.split('\n').map(line => line.trim()).filter((line, i) => line !== '' || i === 0)
  const safe = said.map(line => one ? line.replace(/<!--/g, '\\<!--').replace(/(^|\s)(#+\s*)$/, '$1\\$2') : kept(line))
  const lines = around(safe, words).map((line, i) => (i === 0 ? words.lead : further(words.lead)) + line)
  if (words.under !== undefined) lines.push(words.under)
  const next = spliced(markdown, words.from, words.to, lines)
  return { markdown: next, words: { ...words, to: words.from + lines.length, text } }
}

/** The deck without these words, and without a second empty line where they stood. A comment in them stays. */
export function dropWords(markdown: string, words: Words): string {
  if (words.before !== undefined || words.after !== undefined) {
    const room = QUOTES.exec(words.lead)![0] + (words.kind === 'item' ? '  ' : '')
    return spliced(markdown, words.from, words.to, [room + around([''], words)[0]!])
  }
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
  const next: Words = { kind: words.kind, from: words.to, to: words.to + 1, lead, text }
  return { markdown: spliced(markdown, words.to, words.to, [lead + kept(text)]), words: next }
}

const BULLET = /^(?:[ \t]*>[ \t]?)*([-*+][ \t]+)/

/**
 * A paragraph as a point, or a point as a paragraph, and where it now is. A point next to other points joins them;
 * a paragraph gets an empty line on both sides, or Markdown would read it as more words of the point before it.
 * Nothing for a heading, or where there are no words.
 */
export function listed(markdown: string, words: Words): { markdown: string, words: Words } | undefined {
  if (words.kind === 'heading' || words.text.trim() === '') return undefined
  const all = markdown.split('\n')
  const end = all[words.from]?.endsWith('\r') === true ? '\r' : ''
  const quotes = /^(?:[ \t]*>[ \t]?)*/.exec(words.lead)![0]
  const empty = (line: string | undefined) => line === undefined || line.replace(/^(?:[ \t]*>)*/, '').trim() === ''
  let { from, to } = words
  let lead = quotes
  if (words.kind === 'text') {
    // The lines of the points just before and just after, an empty line away.
    const [above, below] = [empty(all[from - 1]) ? BULLET.exec(all[from - 2] ?? '') : null, empty(all[to]) ? BULLET.exec(all[to + 1] ?? '') : null]
    lead = quotes + ((above ?? below)?.[1] ?? '- ')
    if (below !== null && to < all.length) all.splice(to, 1)
    // A table or a title right under the words would become a part of the point.
    else if (to < all.length && !empty(all[to])) all.splice(to, 0, quotes.trimEnd() + end)
    if (above !== null) {
      all.splice(from - 1, 1)
      from--
      to--
    }
  }
  else {
    if (to < all.length && !empty(all[to])) all.splice(to, 0, quotes.trimEnd() + end)
    if (from > 0 && !empty(all[from - 1])) {
      all.splice(from, 0, quotes.trimEnd() + end)
      from++
      to++
    }
  }
  return setWords(all.join('\n'), { ...words, kind: words.kind === 'text' ? 'item' : 'text', from, to, lead }, words.text)
}

/** The words with `sign` (`**` or `*`) put around what is chosen, or taken off, and what is then chosen. */
export function marked(text: string, from: number, to: number, sign: '**' | '*'): { text: string, from: number, to: number } {
  let [start, end] = [from, to]
  if (from === to) {
    // Only a caret: the word it is in.
    while (start > 0 && !/\s/.test(text[start - 1]!)) start--
    while (end < text.length && !/\s/.test(text[end]!)) end++
    while (start < end && !/[\p{L}\p{N}*]/u.test(text[start]!)) start++
    while (end > start && !/[\p{L}\p{N}*]/u.test(text[end - 1]!)) end--
    if (from < start || from > end) [start, end] = [from, to]
  }
  const words = text.slice(start, end)
  let stars = 0
  while (stars < words.length && words[stars] === '*' && words.at(-1 - stars) === '*') stars++
  // Three stars are both: bold and italic.
  const on = words === sign + sign || (words.length > stars * 2 && (sign === '**' ? stars >= 2 : stars % 2 === 1))
  const said = on ? words.slice(sign.length, -sign.length) : `${sign}${words}${sign}`
  const moved = on ? -sign.length : sign.length
  const next = text.slice(0, start) + said + text.slice(end)
  if (from === to) {
    const caret = Math.max(start, from + moved)
    return { text: next, from: caret, to: caret }
  }
  return { text: next, from: start, to: start + said.length }
}
