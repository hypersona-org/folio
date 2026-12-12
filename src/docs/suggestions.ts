/** One message in the conversation about a suggestion. */
export interface Reply {
  text: string
  author?: string
  created?: string
}

/**
 * A change someone proposed to a page, kept beside it. It names the text it changes, so it still fits when the page
 * changed elsewhere. No `before` means an insertion after `anchor`; no `after` means a removal.
 */
export interface Suggestion {
  /** The stored record, for reading, replying and removing. */
  resource: string
  etag: string
  /** The node that holds the suggestion inside the record. */
  id: string
  about: string
  before?: string
  after?: string
  anchor?: string
  part?: string
  reason?: string
  author?: string
  created?: string
  replies: Reply[]
}

export type SuggestionKind = 'replace' | 'insert' | 'remove'

export function kindOf(suggestion: Suggestion): SuggestionKind {
  if (suggestion.before === undefined) return 'insert'
  if (suggestion.after === undefined) return 'remove'
  return 'replace'
}

/** True when the suggestion puts in a block of its own, such as a new section, and not words inside a sentence. */
export function isBlock(suggestion: Suggestion): boolean {
  const after = suggestion.after ?? ''
  return kindOf(suggestion) === 'insert' && (/^\s*#{1,6}\s/.test(after) || /\n[^\S\n]*\n/.test(after))
}

/** The label the list shows above a suggestion, as in the frame: REPLACE, ADD SECTION, ADD, REMOVE. */
export function label(suggestion: Suggestion): string {
  const kind = kindOf(suggestion)
  const what = kind === 'replace' ? 'Replace' : kind === 'remove' ? 'Remove' : /^\s*#{1,6}\s/.test(suggestion.after ?? '') ? 'Add section' : 'Add'
  return suggestion.part ? `${suggestion.part} · ${what}` : what
}

/** One line that says what the suggestion does, for the list. */
export function summary(suggestion: Suggestion): string {
  const plain = (text: string) => text.replace(/^#{1,6}\s+/gm, '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim()
  const kind = kindOf(suggestion)
  if (kind === 'replace') return `"${plain(suggestion.before!)}" with "${plain(suggestion.after!)}"`
  if (kind === 'remove') return `"${plain(suggestion.before!)}"`
  const after = plain(suggestion.after!)
  // The first heading line, with words after its marks.
  const heading = /^[ \t]*#{1,6}[ \t]+(\S.*)$/m.exec(suggestion.after!)?.[1]
  return heading ? plain(heading) : after
}

/** Where in a text the suggestion applies: the range it replaces, empty for an insertion. */
export interface Place {
  from: number
  to: number
}

/**
 * Finds where the suggestion applies in `text`, or undefined when the text it names is no longer there. With an
 * anchor, the change must follow the anchor; without one, an insertion goes at the end.
 */
export function locate(text: string, suggestion: Suggestion): Place | undefined {
  const anchor = suggestion.anchor ?? ''
  if (suggestion.before !== undefined) {
    if (anchor !== '') {
      const at = text.indexOf(anchor + suggestion.before)
      if (at >= 0) return { from: at + anchor.length, to: at + anchor.length + suggestion.before.length }
    }
    const at = text.indexOf(suggestion.before)
    return at < 0 ? undefined : { from: at, to: at + suggestion.before.length }
  }
  if (anchor === '') return { from: text.length, to: text.length }
  const at = text.indexOf(anchor)
  return at < 0 ? undefined : { from: at + anchor.length, to: at + anchor.length }
}

/** The Markdown with the suggestion applied, or undefined when it no longer fits. */
export function apply(markdown: string, suggestion: Suggestion): string | undefined {
  const place = locate(markdown, suggestion)
  if (place === undefined) return undefined
  const after = suggestion.after ?? ''
  if (isBlock(suggestion)) {
    // A new section starts after the paragraph the anchor ends in, with an empty line around it.
    const end = markdown.indexOf('\n\n', place.to)
    const at = end < 0 ? markdown.length : end
    return `${markdown.slice(0, at).trimEnd()}\n\n${after.trim()}${end < 0 ? '\n' : markdown.slice(at)}`
  }
  return markdown.slice(0, place.from) + after + markdown.slice(place.to)
}
