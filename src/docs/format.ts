import type { IconName } from '@/components/icons'

/** The inline formats the toolbar offers. Each is Markdown: `**`, `_`, `~~`, a backtick, a link. */
export type Format = 'strong' | 'emphasis' | 'strike' | 'code' | 'link'

/** The kinds a block can be turned into. */
export type BlockKind = 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'ordered' | 'todo' | 'quote' | 'codeblock'

/** What the selection is, as the editor tells the page. */
export interface Formatting {
  /** True when nothing is selected: only the caret. */
  empty: boolean
  marks: Format[]
  block: BlockKind
  /** Where the selection is on the screen. */
  rect: DOMRect
  /** The address of the link the selection is in, when it is in one. */
  href?: string
  /** Set when the person pressed Cmd or Ctrl and K. */
  askLink?: boolean
  /** What the whole block is, for the keys that turn it into another kind. None for a table or a divider. */
  kind?: BlockKind | 'callout' | 'toggle'
  /** The block holds a picture or a link, which code cannot show. */
  noCode?: boolean
  /** There is a change of the person to take back. */
  undo?: boolean
}

/** The block kinds as the Text menu lists them, in the words of the slash menu (round v326). */
export const BLOCKS: { kind: BlockKind, name: string, glyph: IconName }[] = [
  { kind: 'text', name: 'Text', glyph: 'text' },
  { kind: 'h1', name: 'Large heading', glyph: 'h1' },
  { kind: 'h2', name: 'Heading', glyph: 'h2' },
  { kind: 'h3', name: 'Small heading', glyph: 'h3' },
  { kind: 'bullet', name: 'List', glyph: 'list' },
  { kind: 'ordered', name: 'Numbered list', glyph: 'ordered' },
  { kind: 'todo', name: 'Checklist', glyph: 'checklist' },
  { kind: 'quote', name: 'Quote', glyph: 'quote' },
  { kind: 'codeblock', name: 'Code', glyph: 'code' },
]

/** What the menu of a block can turn it into: the kinds of text, and the two that hold other blocks. */
export const TURNS: { kind: BlockKind | 'callout' | 'toggle', name: string, glyph: IconName }[] = [
  ...BLOCKS.slice(0, 7),
  { kind: 'callout', name: 'Callout', glyph: 'callout' },
  { kind: 'toggle', name: 'Toggle', glyph: 'chevron-right' },
  ...BLOCKS.slice(7),
]

/** What a slash menu item does: turn the block into a kind, bring in a thing from the person's Hypersona, or start a page in this one. */
export type SlashAction = { block: BlockKind } | { insert: 'table' | 'divider' | 'callout' | 'toggle' } | { hypersona: 'mention' | 'picture' | 'todos' | 'page' | 'page-link' }

export interface SlashItem {
  id: string
  name: string
  hint: string
  /** The Lucide icon the menu shows for it (round v127). */
  glyph: IconName
  /** Other words people type for it. */
  also?: string
  group: 'write' | 'hypersona'
  action: SlashAction
}

/** The slash menu as screen 1.4 of round v326 draws it. The large heading is in the Text menu and in Markdown. */
export const SLASH_ITEMS: SlashItem[] = [
  { id: 'h2', name: 'Heading', hint: 'A new section', glyph: 'h2', also: 'title h2', group: 'write', action: { block: 'h2' } },
  { id: 'h3', name: 'Small heading', hint: 'A part of a section', glyph: 'h3', also: 'subheading h3', group: 'write', action: { block: 'h3' } },
  { id: 'bullet', name: 'List', hint: 'With bullets', glyph: 'list', also: 'bulleted', group: 'write', action: { block: 'bullet' } },
  { id: 'ordered', name: 'Numbered list', hint: 'One after the other', glyph: 'ordered', also: 'ordered steps', group: 'write', action: { block: 'ordered' } },
  { id: 'todo', name: 'Checklist', hint: 'Tick things off', glyph: 'checklist', also: 'to-do todo task checkbox', group: 'write', action: { block: 'todo' } },
  { id: 'callout', name: 'Callout', hint: 'Make a note stand out', glyph: 'callout', also: 'tip warning', group: 'write', action: { insert: 'callout' } },
  { id: 'toggle', name: 'Toggle', hint: 'Hide the details', glyph: 'chevron-right', also: 'fold collapse', group: 'write', action: { insert: 'toggle' } },
  { id: 'quote', name: 'Quote', hint: 'Someone else’s words', glyph: 'quote', group: 'write', action: { block: 'quote' } },
  { id: 'table', name: 'Simple table', hint: 'Rows and columns in the text', glyph: 'table', group: 'write', action: { insert: 'table' } },
  { id: 'code', name: 'Code', hint: 'Shown as it is', glyph: 'code', group: 'write', action: { block: 'codeblock' } },
  { id: 'divider', name: 'Divider', hint: 'Between two parts', glyph: 'divider', also: 'line rule', group: 'write', action: { insert: 'divider' } },
  { id: 'page', name: 'Page', hint: 'A page inside this one', glyph: 'page', also: 'subpage new', group: 'write', action: { hypersona: 'page' } },
  { id: 'page-link', name: 'Link to a page', hint: 'One you already have', glyph: 'link', also: 'mention', group: 'write', action: { hypersona: 'page-link' } },
  { id: 'mention', name: 'Mention a person', hint: 'From your people', glyph: 'at', group: 'hypersona', action: { hypersona: 'mention' } },
  { id: 'picture', name: 'Picture', hint: 'From your pictures', glyph: 'picture', also: 'image photo', group: 'hypersona', action: { hypersona: 'picture' } },
  { id: 'todos', name: 'Link to-dos', hint: 'From your lists', glyph: 'todos', group: 'hypersona', action: { hypersona: 'todos' } },
]

/** The filter after a `/` that is all a paragraph holds, or undefined when the paragraph is anything else. */
export function slashQuery(text: string): string | undefined {
  const match = /^\/([\p{L}\p{N} -]{0,24})$/u.exec(text)
  return match === null ? undefined : match[1]!.trim().toLowerCase()
}

/** The slash items whose name, hint or other words start a word with the filter, in menu order. */
export function slashMatches(query: string, items: SlashItem[] = SLASH_ITEMS): SlashItem[] {
  if (query === '') return items
  return items.filter(item => `${item.name} ${item.hint} ${item.also ?? ''}`.toLowerCase().split(/\s+/).some(word => word.startsWith(query))
    || item.name.toLowerCase().startsWith(query))
}

/** A link address the toolbar accepts: http, https or mailto, else undefined. */
export function linkAddress(input: string): string | undefined {
  const value = input.trim()
  if (value === '') return undefined
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  try {
    const url = new URL(withScheme)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? url.toString() : undefined
  }
  catch {
    return undefined
  }
}
