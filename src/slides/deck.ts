/**
 * A deck is one Markdown file in the Marp format: front matter, then slides split by a line of `---`. Speaker notes
 * are HTML comments that are not Marp directives, as Marp itself reads them. This module reads and edits that text
 * without parsing it into anything else, so a deck an agent wrote stays byte for byte what it wrote, except where the
 * person changed it.
 */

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
const LINK = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g

export function parseDeck(markdown: string): Deck {
  const front = FRONT_MATTER.exec(markdown)
  const frontMatter = front?.[0] ?? ''
  const settings = front === null ? {} : frontMatterValues(front[1] ?? '')
  const slides: Slide[] = []
  let start = frontMatter.length
  let offset = frontMatter.length
  let fence: string | undefined
  const lines = markdown.slice(frontMatter.length).split('\n')
  lines.forEach((line, n) => {
    const plain = line.replace(/\r$/, '')
    const opened = FENCE.exec(plain)?.[1]
    if (fence !== undefined) {
      if (opened !== undefined && opened[0] === fence[0] && opened.length >= fence.length) fence = undefined
    }
    else if (opened !== undefined) {
      fence = opened
    }
    else if (SEPARATOR.test(plain) && !isSetextUnderline(lines, n)) {
      slides.push(slide(markdown, slides.length, start, offset))
      start = offset + line.length + 1
    }
    offset += line.length + 1
  })
  slides.push(slide(markdown, slides.length, start, markdown.length))
  // Marp makes no slide of an empty deck body before the first separator when the front matter is all there is.
  const kept = slides.length > 1 && slides[0]!.text.trim() === '' && frontMatter !== '' ? slides.slice(1).map((s, i) => ({ ...s, index: i })) : slides
  const title = settings.title ?? kept[0]?.title ?? ''
  return { frontMatter, title, ...(settings.footer === undefined ? {} : { footer: settings.footer }), slides: kept }
}

/** A `---` right under a line of text makes that line a heading, not a new slide. */
function isSetextUnderline(lines: string[], n: number): boolean {
  if (!/^ {0,3}-+[ \t]*$/.test(lines[n] ?? '')) return false
  const above = (lines[n - 1] ?? '').trim()
  return above !== '' && !SEPARATOR.test(above) && !/^(?:[-*+]|\d+[.)])\s/.test(above) && !above.startsWith('<!--')
}

function slide(markdown: string, index: number, start: number, end: number): Slide {
  const text = markdown.slice(start, Math.max(start, end))
  const withoutComments = text.replace(COMMENT, '')
  const kicker = /^ {0,3}######[ \t]+(.+?)[ \t#]*$/m.exec(withoutComments)?.[1]
  const heading = /^ {0,3}#{1,5}[ \t]+(.+?)[ \t#]*$/m.exec(withoutComments)?.[1]
  const firstLine = withoutComments.split('\n').map(line => line.trim()).find(line => /\w/.test(line) && !line.startsWith('!['))
  return {
    index,
    start,
    end: Math.max(start, end),
    text,
    title: plainText(heading ?? firstLine ?? ''),
    ...(kicker === undefined ? {} : { kicker: plainText(kicker) }),
    notes: notesOf(text).join('\n\n'),
    media: [...withoutComments.matchAll(LINK)].map(match => match[1]!).filter(href => /^https?:/.test(href)),
  }
}

/** The text a reader sees for a line of Markdown: emphasis, code and link syntax taken out. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^ {0,3}(?:#{1,6}[ \t]+|[-*+][ \t]+|\d+[.)][ \t]+|>[ \t]?)/, '')
    .replace(/(\*\*|__|\*|_|~~|`)(.+?)\1/g, '$2')
    .trim()
}

function notesOf(text: string): string[] {
  return [...text.matchAll(COMMENT)].map(match => (match[1] ?? '').trim()).filter(body => body !== '' && !isDirective(body))
}

function isDirective(body: string): boolean {
  const lines = body.split('\n').map(line => line.trim()).filter(line => line !== '')
  return lines.length > 0 && lines.every((line) => {
    const name = /^_?([A-Za-z]+)\s*:/.exec(line)?.[1]
    return name !== undefined && DIRECTIVES.has(name)
  })
}

function frontMatterValues(yaml: string): { title?: string, footer?: string } {
  const value = (key: string) => {
    const raw = new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(yaml)?.[1]?.trim()
    if (raw === undefined || raw === '') return undefined
    return raw.replace(/^(['"])(.*)\1$/, '$2')
  }
  const title = value('title')
  const footer = value('footer')
  return { ...(title === undefined ? {} : { title }), ...(footer === undefined ? {} : { footer }) }
}

/** Makes notes safe to keep inside one HTML comment. */
function commentBody(notes: string): string {
  return notes.replace(/--+>?/g, match => match.replace(/-/g, '–')).trim()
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
  let text = target.text.replace(/\n?<!--([\s\S]*?)-->[ \t]*/g, (match, body: string) => {
    if (isDirective(body.trim()) || body.trim() === '') return match
    if (written || notes.trim() === '') return ''
    written = true
    return `${match.startsWith('\n') ? '\n' : ''}<!-- ${commentBody(notes)} -->`
  })
  if (!written && notes.trim() !== '') {
    const trailing = /\n*$/.exec(text)?.[0] ?? ''
    text = `${text.slice(0, text.length - trailing.length)}\n\n<!-- ${commentBody(notes)} -->${trailing === '' ? '\n' : trailing}`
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
  const cut = firstNote?.index ?? target.text.replace(/\s*$/, '').length
  const before = target.text.slice(0, cut).replace(/\s*$/, '')
  const after = target.text.slice(cut)
  const text = `${before}\n\n${line}\n${after === '' ? '' : `\n${after.replace(/^\s*/, '')}`}`
  const trailing = /\n*$/.exec(target.text)?.[0] ?? ''
  return markdown.slice(0, target.start) + text.replace(/\n*$/, trailing === '' ? '\n' : trailing) + markdown.slice(target.end)
}

/** Adds an empty slide, headed `title`, after slide `index`; at the end when there is no such slide. */
export function addSlideAfter(markdown: string, index: number, title = 'New slide'): string {
  const slide = parseDeck(markdown).slides[index]
  const at = slide === undefined ? markdown.length : slide.end
  const before = markdown.slice(0, at).replace(/\s*$/, '')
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
