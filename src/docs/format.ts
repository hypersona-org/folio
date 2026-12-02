import type { IconName } from './icons'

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
}

/** The block kinds as the Text menu lists them (frame 467:8916). */
export const BLOCKS: { kind: BlockKind, name: string, glyph: IconName }[] = [
  { kind: 'text', name: 'Text', glyph: 'text' },
  { kind: 'h1', name: 'Heading 1', glyph: 'h1' },
  { kind: 'h2', name: 'Heading 2', glyph: 'h2' },
  { kind: 'h3', name: 'Heading 3', glyph: 'h3' },
  { kind: 'bullet', name: 'Bulleted list', glyph: 'bullet' },
  { kind: 'ordered', name: 'Numbered list', glyph: 'ordered' },
  { kind: 'todo', name: 'To-do list', glyph: 'todo' },
  { kind: 'quote', name: 'Quote', glyph: 'quote' },
  { kind: 'codeblock', name: 'Code', glyph: 'code' },
]

/** What a slash menu item does: turn the block into a kind, or bring in a thing from the person's Hypersona. */
export type SlashAction = { block: BlockKind } | { insert: 'table' | 'divider' | 'callout' } | { hypersona: 'mention' | 'picture' | 'todos' }

export interface SlashItem {
  id: string
  name: string
  hint: string
  /** The Lucide icon the menu shows for it (round v127). */
  glyph: IconName
  /** The Markdown a person can type instead, shown on the right. */
  markdown?: string
  group: 'basic' | 'hypersona'
  action: SlashAction
}

/** The slash menu as frame 466:9285 draws it, with Table, Callout and Divider from round v126. Heading 3 and numbered lists are in the Text menu and in Markdown. */
export const SLASH_ITEMS: SlashItem[] = [
  { id: 'h1', name: 'Heading 1', hint: 'Big section heading', glyph: 'h1', markdown: '#', group: 'basic', action: { block: 'h1' } },
  { id: 'h2', name: 'Heading 2', hint: 'Medium section heading', glyph: 'h2', markdown: '##', group: 'basic', action: { block: 'h2' } },
  { id: 'bullet', name: 'Bulleted list', hint: 'A simple list', glyph: 'bullet', markdown: '-', group: 'basic', action: { block: 'bullet' } },
  { id: 'todo', name: 'To-do list', hint: 'Tick things off on the page', glyph: 'todo', markdown: '[]', group: 'basic', action: { block: 'todo' } },
  { id: 'quote', name: 'Quote', hint: 'Set a passage apart', glyph: 'quote', markdown: '>', group: 'basic', action: { block: 'quote' } },
  { id: 'code', name: 'Code', hint: 'Show code as it is', glyph: 'code', markdown: '```', group: 'basic', action: { block: 'codeblock' } },
  { id: 'table', name: 'Table', hint: 'Rows and columns', glyph: 'table', markdown: '|', group: 'basic', action: { insert: 'table' } },
  { id: 'callout', name: 'Callout', hint: 'Make a note stand out', glyph: 'info', markdown: '> [!NOTE]', group: 'basic', action: { insert: 'callout' } },
  { id: 'divider', name: 'Divider', hint: 'A line between sections', glyph: 'divider', markdown: '---', group: 'basic', action: { insert: 'divider' } },
  { id: 'mention', name: 'Mention a person', hint: 'From your people', glyph: 'at', markdown: '@', group: 'hypersona', action: { hypersona: 'mention' } },
  { id: 'picture', name: 'Picture', hint: 'From your pictures', glyph: 'image', group: 'hypersona', action: { hypersona: 'picture' } },
  { id: 'todos', name: 'Link to-dos', hint: 'From Folio Tasks', glyph: 'listTodo', group: 'hypersona', action: { hypersona: 'todos' } },
]

/** The filter after a `/` that is all a paragraph holds, or undefined when the paragraph is anything else. */
export function slashQuery(text: string): string | undefined {
  const match = /^\/([\p{L}\p{N} -]{0,24})$/u.exec(text)
  return match === null ? undefined : match[1]!.trim().toLowerCase()
}

/** The slash items whose name or hint starts a word with the filter, in menu order. */
export function slashMatches(query: string, items: SlashItem[] = SLASH_ITEMS): SlashItem[] {
  if (query === '') return items
  return items.filter(item => `${item.name} ${item.hint}`.toLowerCase().split(/\s+/).some(word => word.startsWith(query))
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
