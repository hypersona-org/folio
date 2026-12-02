import { parseDeck, plainText } from './deck'
import type { TrackedMark } from './render'

/**
 * Track changes on a deck. A suggestion is kept beside the deck as a record of the docs package's Suggestion kind, the
 * same one Folio Docs reads. It names the exact text it replaces (`before`, absent for an insertion), the text it puts
 * there (`after`, absent for a removal) and the text right before the change (`anchor`), so it can be found again in a
 * deck someone edited since. The deck itself never holds a suggestion: it changes only when the person accepts.
 */
export interface Suggestion {
  /** The node of the suggestion inside its record. */
  id: string
  /** The stored record and its version, for removing it once the person decided. */
  resource?: string
  etag?: string
  /** The deck the suggestion is about. */
  about?: string
  before?: string
  after?: string
  anchor?: string
  /** Where the agent says the change is, such as "Slide 2 · notes". */
  part?: string
  /** Why the agent suggests it, in its own words, when it said. */
  reason?: string
  /** Who suggested it, such as "Claude". */
  author?: string
  /** When the agent made it, for showing suggestions in order. */
  created?: string
}

export type ChangeKind = 'add' | 'remove' | 'change'

export interface PlacedSuggestion {
  suggestion: Suggestion
  /** The slide the change lands on, in the deck with every suggestion applied. */
  slide: number
  /** True when the change is in the slide's speaker notes. */
  inNotes: boolean
  kind: ChangeKind
  mark: TrackedMark
}

/**
 * Where the suggestion's `before` text starts in the deck, or -1 when the deck no longer has it. The same rule as Folio
 * Docs: the anchor and the text together first, then the text alone; an insertion goes right after its anchor, or at
 * the end when it has none.
 */
export function locate(markdown: string, suggestion: Suggestion): number {
  const anchor = suggestion.anchor ?? ''
  const before = suggestion.before ?? ''
  if (before !== '') {
    if (anchor !== '') {
      const at = markdown.indexOf(anchor + before)
      if (at !== -1) return at + anchor.length
    }
    return markdown.indexOf(before)
  }
  if (anchor === '') return markdown.length
  const at = markdown.indexOf(anchor)
  return at === -1 ? -1 : at + anchor.length
}

/** The deck with the suggestion accepted, or the deck unchanged when the suggestion no longer fits it. */
export function apply(markdown: string, suggestion: Suggestion): string {
  const at = locate(markdown, suggestion)
  if (at === -1) return markdown
  return markdown.slice(0, at) + (suggestion.after ?? '') + markdown.slice(at + (suggestion.before ?? '').length)
}

export function kindOf(suggestion: Suggestion): ChangeKind {
  if ((suggestion.before ?? '') === '') return 'add'
  if ((suggestion.after ?? '') === '') return 'remove'
  return 'change'
}

/**
 * Applies every suggestion that still fits, in order, and says where each one landed, for the preview. Suggestions that
 * no longer fit the deck are left out: the list shows them as out of date.
 */
export function proposed(markdown: string, suggestions: readonly Suggestion[]): { markdown: string, placed: PlacedSuggestion[], stale: Suggestion[] } {
  let text = markdown
  const landed: { suggestion: Suggestion, at: number }[] = []
  const stale: Suggestion[] = []
  for (const suggestion of suggestions) {
    const at = locate(text, suggestion)
    if (at === -1) {
      stale.push(suggestion)
      continue
    }
    const after = suggestion.after ?? ''
    const before = suggestion.before ?? ''
    text = text.slice(0, at) + after + text.slice(at + before.length)
    const shift = after.length - before.length
    landed.forEach((l) => {
      if (l.at > at) l.at += shift
    })
    landed.push({ suggestion, at })
  }
  const deck = parseDeck(text)
  const placed = landed.map(({ suggestion, at }) => {
    const slide = Math.max(0, deck.slides.findIndex(s => at >= s.start && at <= s.end))
    const target = deck.slides[slide]
    const inside = target === undefined ? '' : text.slice(target.start, at)
    const inNotes = inside.lastIndexOf('<!--') > inside.lastIndexOf('-->')
    return {
      suggestion,
      slide,
      inNotes,
      kind: kindOf(suggestion),
      mark: { inserted: readable(suggestion.after ?? ''), removed: readable(suggestion.before ?? '') },
    }
  })
  return { markdown: text, placed, stale }
}

/** What a reader sees of a piece of Markdown, comment markers and list syntax taken out. */
export function readable(markdown: string): string {
  return markdown.replace(/<!--|-->/g, '').split('\n').map(plainText).filter(line => line !== '').join(' ')
}

/**
 * The label above a suggestion in the list, such as "Slide 2 · Add line" or "Slide 2 · Notes". It comes from where the
 * change lands now, not from the agent's `part`, which goes out of date when slides move.
 */
export function label(placed: PlacedSuggestion): string {
  const what = placed.inNotes ? 'Notes' : { add: 'Add line', remove: 'Remove', change: 'Change' }[placed.kind]
  return `Slide ${placed.slide + 1} · ${what}`
}

/** One sentence on what a suggestion does, for the list. */
export function summary(placed: PlacedSuggestion): string {
  if (placed.suggestion.reason !== undefined && placed.suggestion.reason.trim() !== '') return placed.suggestion.reason.trim()
  const { inserted, removed } = placed.mark
  if (placed.kind === 'add') return `Adds "${inserted}"`
  if (placed.kind === 'remove') return `Removes "${removed}"`
  return `Changes "${removed}" to "${inserted}"`
}
