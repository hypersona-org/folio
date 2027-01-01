import type { Slide } from './deck'
import { parseDeck } from './deck'
import type { LayoutKey } from './templates'
import { LAYOUTS } from './templates'

/**
 * Moving, copying, deleting and restyling whole slides of a deck. Each takes the deck's Markdown and gives it back with
 * that one change, so every other byte stays as it was written.
 */

/** A slide's text with an empty line at its end: a `---` right under a line of words would make those words a heading. */
export function closed(text: string): string {
  return text.trim() === '' || /\n[ \t]*\r?\n$/.test(text) ? text : `${text.trimEnd()}\n\n`
}

/** The text of the last slide, which no separator follows. */
export const last = (text: string) => `${text.trimEnd()}\n`

/** Writes the slides' texts back in the order given, with the deck's own separators between them. */
function written(markdown: string, slides: readonly Slide[], texts: readonly string[]): string {
  const separators = slides.slice(1).map((slide, i) => markdown.slice(slides[i]!.end, slide.start))
  const body = texts.map((text, i) => i === texts.length - 1 ? last(text) : `${closed(text)}${separators[i] ?? '---\n'}`)
  return markdown.slice(0, slides[0]!.start) + body.join('')
}

/** A slide that comes after a separator starts with an empty line, as Folio writes them. */
export const opened = (text: string) => /^[ \t]*\r?\n/.test(text) ? text : `\n${text}`

/** Moves slide `from` to place `to`. */
export function moveSlide(markdown: string, from: number, to: number): string {
  const { slides } = parseDeck(markdown)
  if (from === to || slides[from] === undefined || slides[to] === undefined) return markdown
  const texts = slides.map(slide => opened(slide.text))
  texts.splice(to, 0, ...texts.splice(from, 1))
  return written(markdown, slides, texts)
}

/** Puts a copy of slide `index` right after it. */
export function copySlide(markdown: string, index: number): string {
  const { slides } = parseDeck(markdown)
  const slide = slides[index]
  if (slide === undefined) return markdown
  const text = opened(slide.text)
  const more = index === slides.length - 1
  return `${markdown.slice(0, slide.start)}${closed(slide.text)}---\n${more ? last(text) : closed(text)}${markdown.slice(slide.end)}`
}

/** Takes slide `index` out. The only slide stays: a deck has at least one. */
export function removeSlide(markdown: string, index: number): string {
  const { slides } = parseDeck(markdown)
  const slide = slides[index]
  if (slide === undefined || slides.length < 2) return markdown
  const next = slides[index + 1]
  if (next !== undefined) return markdown.slice(0, slide.start) + markdown.slice(next.start)
  return last(markdown.slice(0, slides[index - 1]!.end))
}

const CLASS = /<!--[ \t]*_class:([^>]*?)-->/
const NAMES = new Set<string>(LAYOUTS.map(layout => layout.key))

/** Gives slide `index` another layout: the class on the slide. Other classes on it, and its words, stay. */
export function setLayout(markdown: string, index: number, layout: LayoutKey): string {
  const slide = parseDeck(markdown).slides[index]
  if (slide === undefined) return markdown
  const found = CLASS.exec(slide.text)
  const others = (found?.[1] ?? '').trim().split(/\s+/).filter(name => name !== '' && !NAMES.has(name))
  const classes = layout === 'points' ? others : [layout, ...others]
  const line = classes.length === 0 ? '' : `<!-- _class: ${classes.join(' ')} -->`
  let text: string
  if (found !== null) {
    const after = slide.text.slice(found.index + found[0].length)
    text = slide.text.slice(0, found.index) + line + (line === '' ? after.replace(/^[ \t]*(?:\r?\n){1,2}/, '') : after)
  }
  else {
    if (line === '') return markdown
    const start = /^\s*/.exec(slide.text)![0]
    text = `${start.includes('\n') ? start : '\n'}${line}\n\n${slide.text.slice(start.length)}`
  }
  return markdown.slice(0, slide.start) + text + markdown.slice(slide.end)
}
