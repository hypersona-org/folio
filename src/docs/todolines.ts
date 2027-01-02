/**
 * To-do lines in a page that are Folio Tasks to-dos (Figma round v56, approved 20 Nov 2026). A line stays a GitHub task
 * list item in the Markdown, and its text is a link to the to-do's address: `- [ ] [Plant the garlic](https://…)`. The
 * page's metadata mentions the same to-do (`schema:mentions`), which is the RDF statement; the link says which line it
 * is. Every Markdown reader keeps the line readable, and an agent can follow the link.
 */

import { addressLinks, replaceAddressLinks, trailing } from '../text'

/** A task list item in the page's Markdown. */
export interface TodoLine {
  /** The line's number in the Markdown, from 0. */
  line: number
  checked: boolean
  /** What the line says, without the link around it. */
  text: string
  /** The to-do's address, when the line is a link to one. */
  iri?: string
}

const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]\s+(\S.*|)$/

/**
 * The task list items of a page, in order, outside code blocks. A line belongs to a to-do when it links to exactly one
 * address that `isTodo` accepts. That holds while the person is still changing the line's text, so a half-typed rename
 * does not take the line from its to-do.
 */
export function todoLines(markdown: string, isTodo: (href: string) => boolean): TodoLine[] {
  return taskLines(markdown).map(({ line, checked, content }) => {
    const iri = linkedTo(content, isTodo)
    return {
      line,
      checked,
      text: iri === undefined ? content : unescape(replaceAddressLinks(content, link => link.text)),
      ...(iri === undefined ? {} : { iri }),
    }
  })
}

/** The only to-do that the text of a line links to. */
function linkedTo(content: string, isTodo: (href: string) => boolean): string | undefined {
  const todos = new Set(addressLinks(content).map(link => link.address).filter(isTodo))
  return todos.size === 1 ? [...todos][0]! : undefined
}

/** What the lines of to-dos say without their marks, per to-do. `plain` reads the Markdown of one line. */
export function plainNames(markdown: string, isTodo: (href: string) => boolean, plain: (markdown: string) => string): Map<string, string> {
  const names = new Map<string, string>()
  for (const { content } of taskLines(markdown)) {
    const iri = linkedTo(content, isTodo)
    if (iri !== undefined && !names.has(iri)) names.set(iri, plain(content))
  }
  return names
}

function taskLines(markdown: string): { line: number, checked: boolean, content: string }[] {
  const lines: { line: number, checked: boolean, content: string }[] = []
  let fence: string | undefined
  const sources = markdown.split('\n')
  sources.forEach((source, at) => {
    const opens = /^\s*(```|~~~)/.exec(source)
    if (opens !== null) {
      if (fence === undefined) fence = opens[1]
      else if (source.trim().startsWith(fence)) fence = undefined
      return
    }
    if (fence !== undefined) return
    const task = TASK.exec(source)
    if (task === null) return
    let content = task[3]!.trim()
    let line = at
    // Nothing but a line break: the words of the line start below it.
    while (content === '\\' && /^\s+\S/.test(sources[line + 1] ?? '') && !TASK.test(sources[line + 1]!)) content = sources[++line]!.trim()
    lines.push({ line, checked: task[2] !== ' ', content })
  })
  return lines
}

/** The to-dos that have a line in the page, in the order of their first line. */
export function lineTodos(markdown: string, isTodo: (href: string) => boolean): string[] {
  return [...new Set(todoLines(markdown, isTodo).flatMap(line => line.iri === undefined ? [] : [line.iri]))]
}

/**
 * The page with its first line that says `says`, and belongs to no to-do yet, linked to this one, and whether that line
 * is ticked. `says` is the line's text, and where it is known also its Markdown, which finds a line with bold or code in
 * it too. A link to another page (`isPage`) in the line stays. Undefined without such a line.
 */
export function linkedLine(markdown: string, says: { text: string, markdown?: string }, iri: string, isTodo: (href: string) => boolean, isPage: (href: string) => boolean = () => false): { markdown: string, checked: boolean } | undefined {
  const free = todoLines(markdown, isTodo).filter(line => line.iri === undefined)
  const found = free.find(line => line.text === says.markdown) ?? free.find(line => unescape(line.text) === says.text)
  if (found === undefined) return undefined
  const lines = markdown.split('\n')
  const source = lines[found.line]!.trimEnd()
  // A single backslash at the end stands for a line break: in the link it would escape the bracket that closes it.
  const text = trailing(found.text, '\\').length % 2 === 1 ? found.text.slice(0, -1) : found.text
  lines[found.line] = `${source.slice(0, source.length - found.text.length)}${around(text, iri, isPage)}${found.text.slice(text.length)}`
  return { markdown: lines.join('\n'), checked: found.checked }
}

/** What the person changed on the to-do lines of a page, between two versions of its Markdown. */
export interface LineChanges {
  /** Lines that still link the same to-do, but say something else or are ticked differently now. */
  changed: { iri: string, text: string, checked: boolean }[]
  /** To-dos whose last line is gone: the page no longer mentions them, and they stay in Folio Tasks. */
  removed: { iri: string, text: string }[]
  /** To-dos that got a line, as when a line comes back with Undo. */
  added: string[]
}

export function lineChanges(before: string, after: string, isTodo: (href: string) => boolean): LineChanges {
  const first = (lines: TodoLine[]) => {
    const found = new Map<string, TodoLine>()
    for (const line of lines) if (line.iri !== undefined && !found.has(line.iri)) found.set(line.iri, line)
    return found
  }
  const old = first(todoLines(before, isTodo))
  const now = first(todoLines(after, isTodo))
  const changes: LineChanges = { changed: [], removed: [], added: [] }
  for (const [iri, line] of now) {
    const was = old.get(iri)
    if (was === undefined) changes.added.push(iri)
    else if (was.text !== line.text || was.checked !== line.checked) changes.changed.push({ iri, text: line.text, checked: line.checked })
  }
  for (const [iri, line] of old) if (!now.has(iri)) changes.removed.push({ iri, text: line.text })
  return changes
}

/** The to-dos whose lines say something else, or are ticked differently, than in the version of the page before. */
export interface TypedOn {
  names: Set<string>
  ticks: Set<string>
}

export function typedOn(before: string, after: string, isTodo: (href: string) => boolean): TypedOn {
  const was = new Map(todoLines(before, isTodo).map(line => [line.iri, line]))
  const typed: TypedOn = { names: new Set(), ticks: new Set() }
  for (const { iri, text, checked } of todoLines(after, isTodo)) {
    const old = iri === undefined ? undefined : was.get(iri)
    if (iri === undefined || old === undefined) continue
    if (old.text !== text) typed.names.add(iri)
    if (old.checked !== checked) typed.ticks.add(iri)
  }
  return typed
}

/** The Markdown link text for a to-do's name: brackets and backslashes are escaped, so the link stays one link. */
export function linkText(name: string): string {
  return name.replace(/[\\[\]]/g, match => `\\${match}`)
}

/** What a to-do line's Markdown holds, read by `todoLines`: for a line written by the editor on its own. */
export function todoSource(markdown: string): string | undefined {
  return taskLines(markdown.trim())[0]?.content
}

/**
 * The Markdown of a line with its words linked to the to-do and its links to other pages left as they are. Bold or crossed
 * out words can begin before such a link and end after it: then the to-do's link goes around all of them.
 */
function around(markdown: string, iri: string, isPage: (href: string) => boolean): string {
  const pages = addressLinks(markdown).filter(link => isPage(link.address))
  const parts = [...pages.map((page, i) => markdown.slice(pages[i - 1]?.end ?? 0, page.start)), markdown.slice(pages.at(-1)?.end ?? 0)]
  if (pages.length === 0 || parts.some(part => /[*_~]/.test(part))) return `[${asLinkText(markdown)}](${iri})`
  const linked = (part: string) => {
    const words = part.trim()
    return words === '' ? part : part.replace(words, () => `[${asLinkText(words)}](${iri})`)
  }
  return parts.map((part, i) => linked(part) + (pages[i] === undefined ? '' : markdown.slice(pages[i].start, pages[i].end))).join('')
}

/** A line's Markdown as the text of one link around all of it: no link in it, and no bare bracket. */
function asLinkText(markdown: string): string {
  return withEscapedBrackets(replaceAddressLinks(markdown, link => link.text).replace(/<((?:https?:|mailto:)[^<>\s]*)>/g, '$1'))
}

/** Escapes each bracket that would end or open a link. What is escaped already stays, and so does a code span. */
function withEscapedBrackets(markdown: string): string {
  let out = ''
  let at = 0
  while (at < markdown.length) {
    const char = markdown[at]!
    let end = at + 1
    if (char === '\\') end++
    else if (char === '`') end = codeEnd(markdown, at)
    out += char === '[' || char === ']' ? `\\${char}` : markdown.slice(at, end)
    at = end
  }
  return out
}

/** Where the code span that starts at `start` ends: after the next run of as many backticks, or else after its own. */
function codeEnd(markdown: string, start: number): number {
  const runEnd = (from: number) => {
    let to = from
    while (markdown[to] === '`') to++
    return to
  }
  const opened = runEnd(start)
  let from = markdown.indexOf('`', opened)
  while (from !== -1) {
    const to = runEnd(from)
    if (to - from === opened - start) return to
    from = markdown.indexOf('`', to)
  }
  return opened
}

function unescape(text: string): string {
  return text.replace(/\\(.)/g, '$1')
}
