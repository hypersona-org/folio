import { parseDeck } from './deck'

/**
 * The slide layouts, themes and starter decks of Folio Slides (Figma v67). Each is plain Marp Markdown: a layout is a
 * class on a slide (`<!-- _class: columns -->`), a theme is the `theme:` line of the front matter, and a starter is a
 * deck to copy. So a deck made from them still opens in any Marp tool, and an agent can write the same lines.
 */

export type LayoutKey = 'cover' | 'points' | 'picture' | 'columns' | 'quote' | 'number' | 'part' | 'closing'

export interface Layout {
  key: LayoutKey
  name: string
  note: string
  /** The new slide's Markdown, without the `---` that starts it. */
  markdown: string
}

export const LAYOUTS: readonly Layout[] = [
  { key: 'cover', name: 'Title', note: 'Cover with the sun', markdown: '<!-- _class: cover -->\n\n# A title' },
  { key: 'points', name: 'Title and points', note: 'Up to six points', markdown: '## A title\n\n- A point\n- Another point\n- One more' },
  { key: 'picture', name: 'Picture right', note: 'Words left, picture right', markdown: '<!-- _class: picture -->\n\n## A title\n\n- A point\n- Another point' },
  { key: 'columns', name: 'Two columns', note: 'Compare two sides', markdown: '<!-- _class: columns -->\n\n## Two sides\n\n### One side\n\n- A point\n- Another point\n\n### The other side\n\n- A point\n- Another point' },
  { key: 'quote', name: 'Quote', note: 'One sentence, large', markdown: '<!-- _class: quote -->\n\n> A sentence worth remembering, said once.\n\nWho said it' },
  { key: 'number', name: 'Big number', note: 'A figure and what it means', markdown: '<!-- _class: number -->\n\n# 72%\n\nWhat the number means' },
  { key: 'part', name: 'Section', note: 'Starts a new part', markdown: '<!-- _class: part -->\n\n## Part two' },
  { key: 'closing', name: 'Closing', note: 'Thanks and next steps', markdown: '<!-- _class: closing -->\n\n# Thank you\n\nQuestions, and what happens next' },
]

export type ThemeKey = 'paper' | 'night' | 'studio' | 'glaze' | 'clay'

export interface DeckTheme {
  key: ThemeKey
  name: string
  note: string
}

export const DECK_THEMES: readonly DeckTheme[] = [
  { key: 'paper', name: 'Paper', note: 'Warm paper, dark cover' },
  { key: 'night', name: 'Night', note: 'Dark slides, gold accent' },
  { key: 'studio', name: 'Studio', note: 'White slides, blue cover' },
  { key: 'glaze', name: 'Glaze', note: 'Deep green, gold accent' },
  { key: 'clay', name: 'Clay', note: 'Warm clay, yellow accent' },
]

/** The theme a deck uses. `folio`, the name decks had before there were themes, is Paper. */
export function themeOf(markdown: string): ThemeKey {
  const value = frontMatterValue(markdown, 'theme')
  return DECK_THEMES.some(t => t.key === value) ? value as ThemeKey : 'paper'
}

export type StarterKey = 'blank' | 'update' | 'plan' | 'recap' | 'workshop' | 'weekly'

export interface Starter {
  key: StarterKey
  name: string
  note: string
  /** The layouts after the cover, as the gallery draws them. */
  preview: readonly LayoutKey[]
  slides: (title: string) => string[]
}

export const STARTERS: readonly Starter[] = [
  {
    key: 'blank', name: 'Blank', note: '2 slides · a cover and one slide', preview: ['points'],
    slides: () => ['###### 2 · The plan\n\n## What we will do\n\n- One thing that matters\n- One thing that can wait\n- One question for the room\n\n<!-- Start with the thing that matters most. -->'],
  },
  {
    key: 'update', name: 'Project update', note: '6 slides · where we are, numbers, risks, next steps', preview: ['points', 'number'],
    slides: () => [
      '## Where we are\n\n- What we finished since last time\n- What we are working on now\n- What we decided',
      '<!-- _class: number -->\n\n# 72%\n\nOf the work is done',
      '<!-- _class: columns -->\n\n## Going well, and not\n\n### Going well\n\n- A thing that went well\n\n### Needs help\n\n- A thing that is stuck',
      '## Risks\n\n- What could slip, and what we do then',
      '<!-- _class: closing -->\n\n# Next steps\n\nWho does what, by when',
    ],
  },
  {
    key: 'plan', name: 'Plan', note: '5 slides · goal, steps, who does what, dates', preview: ['columns', 'points'],
    slides: () => [
      '## The goal\n\n- What we want to be true when we are done',
      '## The steps\n\n1. The first step\n2. The second step\n3. The third step',
      '<!-- _class: columns -->\n\n## Who does what\n\n### Us\n\n- A task\n\n### Others\n\n- A task',
      '## Dates\n\n- A date and what is done by then',
    ],
  },
  {
    key: 'recap', name: 'Trip or event recap', note: '6 slides · pictures, highlights, what it cost', preview: ['picture', 'number'],
    slides: () => [
      '<!-- _class: picture -->\n\n## Where we went\n\n- The place\n- The days',
      '## Highlights\n\n- The best moment\n- A surprise\n- What we would do again',
      '<!-- _class: picture -->\n\n## In pictures\n\n- A picture and what it shows',
      '<!-- _class: number -->\n\n# €420\n\nWhat it cost, all in',
      '<!-- _class: closing -->\n\n# Next time\n\nWhat we would change',
    ],
  },
  {
    key: 'workshop', name: 'Workshop', note: '7 slides · agenda, exercises, a quote, wrap-up', preview: ['points', 'quote'],
    slides: () => [
      '## Agenda\n\n1. Welcome\n2. Exercise one\n3. Exercise two\n4. Wrap-up',
      '<!-- _class: part -->\n\n## Exercise one',
      '## What to do\n\n- The task, in one sentence\n- How long it takes',
      '<!-- _class: quote -->\n\n> A sentence worth remembering, said once.\n\nWho said it',
      '<!-- _class: part -->\n\n## Exercise two',
      '<!-- _class: closing -->\n\n# Thank you\n\nWhat we take home',
    ],
  },
  {
    key: 'weekly', name: 'Weekly review', note: '4 slides · done, doing, blocked, next week', preview: ['columns', 'points'],
    slides: () => [
      '<!-- _class: columns -->\n\n## This week\n\n### Done\n\n- A thing that is done\n\n### Doing\n\n- A thing in progress',
      '## Blocked\n\n- What waits on whom',
      '## Next week\n\n- The one thing that matters most',
    ],
  },
]

/** The value of a slide's first `<!-- _class: ... -->` directive, read without a backtracking regular expression. */
function classDirective(text: string): string | undefined {
  for (const open of text.matchAll(/<!--\s*_class:/g)) {
    const from = open.index + open[0].length
    const close = text.indexOf('>', from)
    if (close >= 0 && text.slice(from, close).endsWith('--')) return text.slice(from, close - 2)
  }
  return undefined
}

/** The layout of a slide: its Marp class when it is one of the layouts, else Title and points. */
export function layoutOf(text: string): LayoutKey {
  const classes = classDirective(text)?.split(/\s+/) ?? []
  return LAYOUTS.find(l => l.key !== 'points' && classes.includes(l.key))?.key ?? 'points'
}

/** The slides the gallery draws for a starter: the cover, then the first slide in each of its preview layouts. */
export function previewSlides(key: StarterKey): number[] {
  const starter = STARTERS.find(s => s.key === key) ?? STARTERS[0]!
  const slides = [`<!-- _class: cover -->`, ...starter.slides('')]
  const picked = starter.preview.map(layout => slides.findIndex((text, i) => i > 0 && layoutOf(text) === layout)).filter(i => i > 0)
  return [0, ...picked]
}

/** One line of front matter: quoted when YAML would read it as something other than plain text. */
function yamlText(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim()
  const plain = /^[\wÀ-￿][^:#'"]*$/.test(clean) && !/\s$/.test(clean)
  return plain && !readsAsOtherThanText(clean) ? clean : JSON.stringify(clean)
}

/** Words and numbers YAML reads as a boolean, null or number rather than text, such as `no`, `null`, `2026` or `1.5`. */
function readsAsOtherThanText(value: string): boolean {
  return /^(?:y|n|yes|no|true|false|on|off|null|~)$/i.test(value)
    || /^[-+]?(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(value)
    || /^[-+]?\.(?:inf|nan)$/i.test(value)
    || /^0[xob][\da-f_]+$/i.test(value)
    || /^\d{4}-\d\d-\d\d/.test(value)
}

/** A new deck from a starter, in a theme, with its name on the cover and in the footer. */
export function starterMarkdown(key: StarterKey, title: string, theme: ThemeKey = 'paper'): string {
  const starter = STARTERS.find(s => s.key === key) ?? STARTERS[0]!
  const name = title.replace(/[\r\n]+/g, ' ').trim() || 'Untitled deck'
  const front = `---\nmarp: true\ntheme: ${theme}\npaginate: true\ntitle: ${yamlText(name)}\nfooter: ${yamlText(name)}\n---\n`
  const cover = `<!-- _class: cover -->\n\n# ${name}`
  return `${front}\n${[cover, ...starter.slides(name)].join('\n\n---\n\n')}\n`
}

/** Adds a slide in a layout after slide `index`; at the end when there is no such slide. */
export function addLayoutAfter(markdown: string, index: number, layout: LayoutKey): string {
  const chosen = LAYOUTS.find(l => l.key === layout) ?? LAYOUTS[1]!
  const slide = parseDeck(markdown).slides[index]
  const at = slide === undefined ? markdown.length : slide.end
  const before = markdown.slice(0, at).trimEnd()
  return `${before}\n\n---\n\n${chosen.markdown}\n${markdown.slice(at).replace(/^[ \t]*\r?\n?/, '\n')}`
}

const FRONT = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

function frontMatterValue(markdown: string, key: string): string | undefined {
  const yaml = FRONT.exec(markdown)?.[1]
  const raw = yaml === undefined ? undefined : new RegExp(`^${key}:[ \\t]*(.*)$`, 'm').exec(yaml)?.[1]?.trim()
  if (raw === undefined || raw === '') return undefined
  return raw.replace(/^(['"])(.*)\1$/, '$2')
}

/** Sets one line of the front matter, adding the line, or the front matter itself, when it is not there. */
export function setFrontMatter(markdown: string, key: string, value: string): string {
  const line = `${key}: ${yamlText(value)}`
  const front = FRONT.exec(markdown)
  if (front === null) return `---\nmarp: true\n${line}\n---\n\n${markdown}`
  const yaml = front[1] ?? ''
  const pattern = new RegExp(`^${key}:.*$`, 'm')
  // Replaced by functions: a name with `$&` or `$1` in it would otherwise be read as a pattern.
  const next = pattern.test(yaml) ? yaml.replace(pattern, () => line) : `${yaml}\n${line}`
  return markdown.replace(FRONT, match => match.replace(yaml, () => next))
}

/** Changes the deck's theme. */
export function setTheme(markdown: string, theme: ThemeKey): string {
  return setFrontMatter(markdown, 'theme', theme)
}

/**
 * Renames a deck: the `title:` line, and the footer and the cover's first heading where they still say the old name,
 * so a rename shows on the slides and leaves words the person changed alone.
 */
export function renameDeck(markdown: string, name: string): string {
  const next = name.replace(/[\r\n]+/g, ' ').trim()
  if (next === '') return markdown
  const deck = parseDeck(markdown)
  const old = deck.title.trim()
  let out = setFrontMatter(markdown, 'title', next)
  if (deck.footer !== undefined && deck.footer.trim() === old) out = setFrontMatter(out, 'footer', next)
  const cover = parseDeck(out).slides[0]
  if (cover !== undefined && old !== '') {
    const escaped = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const text = cover.text.replace(new RegExp(`^(#{1,2}[ \\t]+)${escaped}[ \\t]*$`, 'm'), (_, hashes: string) => `${hashes}${next}`)
    out = out.slice(0, cover.start) + text + out.slice(cover.end)
  }
  return out
}
