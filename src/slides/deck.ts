/**
 * A deck is one Markdown file in the Marp format: front matter, then slides split by a line of `---`. Speaker notes
 * are HTML comments that are not Marp directives, as Marp itself reads them. This module reads and edits that text
 * without parsing it into anything else, so a deck an agent wrote stays byte for byte what it wrote, except where the
 * person changed it.
 */

import { replaceLinks, trailing, withoutTrailing } from '../text'

export interface Slide {
  /** Zero-based position in the deck. */
  index: number
  /** Where the slide's own text starts and ends in the deck, the separator lines excluded. */
  start: number
  end: number
  /** The slide's Markdown. */
  text: string
  /** The first heading's text, or the first line with words in it. */
  title: string
  /** The slide's kicker, an h6 above the title such as "2 · The plan", when it has one. */
  kicker?: string
  /** Speaker notes, the comments of the slide that are not directives, joined by a blank line. */
  notes: string
  /** Media the slide links to. */
  media: string[]
}

export interface Deck {
  /** The front matter, `---` lines included, or an empty string. */
  frontMatter: string
  /** `title:` from the front matter, or the first slide's title. */
  title: string
  /** `footer:` from the front matter. */
  footer?: string
  /** `author:` from the front matter. */
  author?: string
  slides: Slide[]
}

/** The directives Marp reads from a comment, local (`_name`) or global. A comment that sets one is not a note. */
const DIRECTIVES = new Set([
  'theme', 'style', 'headingDivider', 'lang', 'math', 'title', 'description', 'author', 'image', 'keywords', 'url',
  'marp', 'size', 'paginate', 'header', 'footer', 'class', 'backgroundColor', 'backgroundImage', 'backgroundPosition',
  'backgroundRepeat', 'backgroundSize', 'color',
])

const FRONT_MATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/
/** A thematic break on its own line: Marp starts a new slide at each one. */
const SEPARATOR = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/
const FENCE = /^ {0,3}(`{3,}|~{3,})/
const COMMENT = /<!--([\s\S]*?)-->/g
/** A comment that Marp reads as a block: up to the line that closes it, whatever stands in between. */
const COMMENT_LINE = /^ {0,3}<!--/
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/
/** A point or a quote. The words right under it belong to it, and no line of `---` makes them a heading. */
const POINT = /^ {0,3}(?:(?:[-*+]|\d+[.)])[ \t]|>)/
const UNDERLINE = /^ {0,3}(?:-+|=+)[ \t]*$/

export function parseDeck(markdown: string): Deck {
  const front = FRONT_MATTER.exec(markdown)
  const frontMatter = front?.[0] ?? ''
  const settings = front === null ? {} : frontMatterValues(front[1] ?? '')
  const slides: Slide[] = []
  let start = frontMatter.length
  let offset = frontMatter.length
  let fence: string | undefined
  let comment = false
  // A `---` right under words makes them a heading, not a new slide, and a comment right under words is part of them.
  let words: 'plain' | 'point' | undefined
  for (const line of markdown.slice(frontMatter.length).split('\n')) {
    const plain = line.replace(/\r$/, '')
    const opened = FENCE.exec(plain)?.[1]
    const under = words
    words = undefined
    if (comment) {
      comment = !plain.includes('-->')
    }
    else if (fence !== undefined) {
      if (opened !== undefined && opened[0] === fence[0] && opened.length >= fence.length) fence = undefined
    }
    else if (opened !== undefined) {
      fence = opened
    }
    else if (under === undefined && COMMENT_LINE.test(plain)) {
      comment = !plain.includes('-->')
    }
    else if (SEPARATOR.test(plain) && !(under === 'plain' && UNDERLINE.test(plain))) {
      slides.push(slide(markdown, slides.length, start, offset))
      start = offset + line.length + 1
    }
    else if (POINT.test(plain)) {
      words = 'point'
    }
    else if (plain.trim() !== '' && !HEADING.test(plain) && !(under === 'plain' && UNDERLINE.test(plain))) {
      words = under ?? 'plain'
    }
    offset += line.length + 1
  }
  slides.push(slide(markdown, slides.length, start, markdown.length))
  // Marp makes no slide of an empty deck body before the first separator when the front matter is all there is.
  const kept = slides.length > 1 && slides[0]!.text.trim() === '' && frontMatter !== '' ? slides.slice(1).map((s, i) => ({ ...s, index: i })) : slides
  const title = settings.title ?? kept[0]?.title ?? ''
  return {
    frontMatter,
    title,
    ...(settings.footer === undefined ? {} : { footer: settings.footer }),
    ...(settings.author === undefined ? {} : { author: settings.author }),
    slides: kept,
  }
}

function slide(markdown: string, index: number, start: number, end: number): Slide {
  const text = markdown.slice(start, Math.max(start, end))
  const withoutComments = text.replace(COMMENT, '')
  const kicker = headingText(/^ {0,3}######[ \t]+(\S.*)$/m.exec(withoutComments)?.[1])
  const heading = headingText(/^ {0,3}#{1,5}[ \t]+(\S.*)$/m.exec(withoutComments)?.[1])
  const firstLine = withoutComments.split('\n').map(line => line.trim()).find(line => /\w/.test(line) && !line.startsWith('!['))
  return {
    index,
    start,
    end: Math.max(start, end),
    text,
    title: plainText(heading ?? firstLine ?? ''),
    ...(kicker === undefined ? {} : { kicker: plainText(kicker) }),
    notes: notesOf(text).join('\n\n'),
    media: linkAddresses(withoutComments).filter(href => /^https?:/.test(href)),
  }
}

/** A heading's words without the signs that may close it, `## Costs ##`. In `# C#` the sign belongs to the word. */
export function withoutClosing(text: string): string {
  const said = text.trimEnd()
  let end = said.length
  while (end > 0 && said[end - 1] === '#') end--
  return end === 0 || /[ \t]/.test(said[end - 1]!) ? said.slice(0, end).trimEnd() : said
}

/** A heading's text as a title; a heading of only `#` keeps its first one. */
const headingText = (line: string | undefined) => line === undefined ? undefined : withoutClosing(line) || '#'

const SPACE = /\s/

/**
 * The addresses of the links and images in `markdown`, in order: `[text](address)`, `[text](<address>)` and either
 * with a `"title"`. One pass per `[`, where a regular expression for this backtracks on a long run of `[`.
 */
export function linkAddresses(markdown: string): string[] {
  const addresses: string[] = []
  let from = 0
  for (let open = markdown.indexOf('[', from); open !== -1; open = markdown.indexOf('[', from)) {
    const close = markdown.indexOf(']', open + 1)
    if (close === -1) break
    const link = markdown[close + 1] === '(' ? linkAt(markdown, close + 2) : undefined
    // Every [ before this ] meets the same ], so after a miss the search goes on after it.
    if (link === undefined) {
      from = close + 1
      continue
    }
    addresses.push(link.address)
    from = link.end
  }
  return addresses
}

/** The address and end of a link whose `(` ends just before `at`, or undefined when it is not one. */
function linkAt(markdown: string, at: number): { address: string, end: number } | undefined {
  let i = skipSpace(markdown, at)
  const bracketed = markdown[i] === '<' && isAddressChar(markdown[i + 1])
  if (bracketed) i++
  const start = i
  while (isAddressChar(markdown[i])) i++
  if (i === start) return undefined
  const address = markdown.slice(start, i)
  if (markdown[i] === '>') i++
  i = afterTitle(markdown, i)
  i = skipSpace(markdown, i)
  return markdown[i] === ')' ? { address, end: i + 1 } : undefined
}

function isAddressChar(char: string | undefined): boolean {
  return char !== undefined && char !== ')' && char !== '>' && !SPACE.test(char)
}

function skipSpace(text: string, at: number): number {
  let i = at
  while (i < text.length && SPACE.test(text[i]!)) i++
  return i
}

/** After a link's ` "title"` that starts at `at`, or `at` when there is none. */
function afterTitle(markdown: string, at: number): number {
  const quote = skipSpace(markdown, at)
  if (quote === at || markdown[quote] !== '"') return at
  const end = markdown.indexOf('"', quote + 1)
  return end === -1 ? at : end + 1
}

/** The text a reader sees for a line of Markdown: emphasis, code and link syntax taken out. */
export function plainText(markdown: string): string {
  return replaceLinks(replaceLinks(markdown, true, () => ''), false, label => label)
    .replace(/^ {0,3}(?:#{1,6}[ \t]+|[-*+][ \t]+|\d+[.)][ \t]+|>[ \t]?)/, '')
    // A sign inside a word, such as in max_row_count, or with a space on each side, such as in 5 * 3, is a sign.
    .replace(/(?<!\\)(\*\*|\*|~~|`)(?=\S)(.+?)(?<=[^\s\\])\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}\\])(__|_)(?=\S)(.+?)(?<=[^\s\\])\1(?![\p{L}\p{N}])/gu, '$2')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .trim()
}

function notesOf(text: string): string[] {
  return [...text.matchAll(COMMENT)].map(match => (match[1] ?? '').trim()).filter(body => body !== '' && !isDirective(body))
}

/** What a deck says, for Find: its slides and their notes, without the settings Marp reads. */
export function wordsOf(markdown: string): string {
  const front = FRONT_MATTER.exec(markdown)?.[0] ?? ''
  return markdown.slice(front.length).replace(COMMENT, (_, body: string) => isDirective(body) ? ' ' : ` ${body} `)
}

export function isDirective(body: string): boolean {
  const lines = body.split('\n').map(line => line.trim()).filter(line => line !== '')
  return lines.length > 0 && lines.every((line) => {
    const name = /^_?([A-Za-z]+)\s*:/.exec(line)?.[1]
    return name !== undefined && DIRECTIVES.has(name)
  })
}

function frontMatterValues(yaml: string): { title?: string, footer?: string, author?: string } {
  const value = (key: string) => {
    const raw = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(yaml)?.[1]?.trim()
    if (raw === undefined || raw === '') return undefined
    return raw.replace(/^(['"])(.*)\1$/, '$2')
  }
  const title = value('title')
  const footer = value('footer')
  const author = value('author')
  return {
    ...(title === undefined ? {} : { title }),
    ...(footer === undefined ? {} : { footer }),
    ...(author === undefined ? {} : { author }),
  }
}

/** Makes notes safe to keep inside one HTML comment: nothing in them ends it. */
export function commentBody(notes: string): string {
  return notes.replace(/-->/g, '––>').trim()
}

/** Whether the comment `match` at `at` starts a line, with no words right above it. */
function ownLine(text: string, at: number, match: string): boolean {
  if (!match.startsWith('\n')) return at === 0
  const above = text.slice(0, at).split('\n').at(-1)!.trim()
  return above === '' || /^#{1,6}\s/.test(above)
}

/**
 * Replaces the speaker notes of one slide. The first note comment takes the new text and the others go, so a slide
 * keeps one comment for its notes. Empty notes remove the comment.
 */
export function setNotes(markdown: string, index: number, notes: string): string {
  const deck = parseDeck(markdown)
  const target = deck.slides[index]
  if (target === undefined) return markdown
  let written = false
  const long = notes.trim().includes('\n')
  let text = target.text.replace(/\n?<!--([\s\S]*?)-->[ \t]*/g, (match, body: string, at: number) => {
    if (isDirective(body.trim()) || body.trim() === '') return match
    if (written || notes.trim() === '') return ''
    // Notes of more lines stand on their own. Among the words of a slide, an empty line in them would end the comment.
    if (long && !ownLine(target.text, at, match)) return ''
    written = true
    return `${match.startsWith('\n') ? '\n' : ''}<!-- ${commentBody(notes)} -->`
  })
  if (!written && notes.trim() !== '') {
    const end = trailing(text, '\n')
    text = `${withoutTrailing(text, '\n')}\n\n<!-- ${commentBody(notes)} -->${end === '' ? '\n' : end}`
  }
  return markdown.slice(0, target.start) + text + markdown.slice(target.end)
}

/**
 * Adds a line of Markdown to the end of one slide's content, before its notes, such as an image link the person
 * inserted. The slide's notes stay last.
 */
export function appendToSlide(markdown: string, index: number, line: string): string {
  const deck = parseDeck(markdown)
  const target = deck.slides[index]
  if (target === undefined) return markdown
  const firstNote = [...target.text.matchAll(COMMENT)].find(match => !isDirective((match[1] ?? '').trim()))
  const cut = firstNote?.index ?? target.text.trimEnd().length
  const before = target.text.slice(0, cut).trimEnd()
  const after = target.text.slice(cut)
  const text = `${before}\n\n${line}\n${after === '' ? '' : `\n${after.replace(/^\s*/, '')}`}`
  const end = trailing(target.text, '\n')
  return markdown.slice(0, target.start) + withoutTrailing(text, '\n') + (end === '' ? '\n' : end) + markdown.slice(target.end)
}

/** Adds an empty slide, headed `title`, after slide `index`; at the end when there is no such slide. */
export function addSlideAfter(markdown: string, index: number, title = 'New slide'): string {
  const slide = parseDeck(markdown).slides[index]
  const at = slide === undefined ? markdown.length : slide.end
  const before = markdown.slice(0, at).trimEnd()
  return `${before}\n\n---\n\n## ${title}\n${markdown.slice(at).replace(/^[ \t]*\r?\n?/, '\n')}`
}

/** The Markdown for media on a slide. Alt text goes in the image's alt, after Marp's size keyword. */
export function mediaMarkdown(kind: 'image' | 'video' | 'file', iri: string, name: string, alt = ''): string {
  const clean = (text: string) => text.replace(/[[\]\n]/g, ' ').trim()
  if (kind === 'image') return `![${[clean(alt), 'w:420'].filter(Boolean).join(' ')}](${iri})`
  if (kind === 'video') return `![${['video', clean(alt)].filter(Boolean).join(' ')}](${iri})`
  return `[${clean(name) || 'File'}](${iri})`
}

/** The index of the slide that holds a position in the deck text, for an editor cursor. */
export function slideAt(deck: Deck, position: number): number {
  const found = deck.slides.findIndex(s => position <= s.end)
  return found === -1 ? Math.max(0, deck.slides.length - 1) : found
}

/** The deck a new Slides user starts with. Synthetic content only. */
export function starterDeck(title: string): string {
  return `---
marp: true
theme: folio
paginate: true
title: ${title}
footer: ${title}
---

<!-- _class: cover -->

# ${title}

---

###### 2 · The plan

## What we will do

- One thing that matters
- One thing that can wait
- One question for the room

<!-- Start with the thing that matters most. -->
`
}
