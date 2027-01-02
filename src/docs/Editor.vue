<script setup lang="ts">
import { iconMarkup } from '@/components/icons'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Editor, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, parserCtx, remarkStringifyOptionsCtx, rootCtx, schemaCtx, serializerCtx } from '@milkdown/kit/core'
import {
  commonmark, createCodeBlockCommand, imageSchema, insertHrCommand, toggleEmphasisCommand, toggleInlineCodeCommand, toggleLinkCommand,
  toggleStrongCommand, turnIntoTextCommand, wrapInBlockquoteCommand, wrapInBulletListCommand, wrapInHeadingCommand,
  wrapInOrderedListCommand,
} from '@milkdown/kit/preset/commonmark'
import { gfm, insertTableCommand, toggleStrikethroughCommand } from '@milkdown/kit/preset/gfm'
import { tableBlock, tableBlockConfig } from '@milkdown/kit/component/table-block'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { cursor } from '@milkdown/kit/plugin/cursor'
import { BlockProvider, block, blockSpec } from '@milkdown/kit/plugin/block'
import { computeDocDiff } from '@milkdown/kit/prose'
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state'
import { CellSelection } from '@milkdown/kit/prose/tables'
import { wrapIn } from '@milkdown/kit/prose/commands'
import { calloutSchema, remarkCallouts } from './callout'
import type { CalloutKind } from './callout'
import { drawingKeys, drawingView, drawings } from './drawing'
import { TABLE_ICONS, plainTables, tableCells, tableKeys } from './table'
import { remarkToggles, toggleKeys, toggleSchema, toggleTitleSchema, toggleView, toggles } from './toggle'
import { act, blockAt, follow, holdsMore, kindAt, lineUnder, move, turnTyped } from './blocks'
import type { BlockAction, TurnKind } from './blocks'
import type { BlockMenuFor } from './BlockMenu.vue'
import type { Part } from './PageOutline.vue'
import { history, undoCommand } from '@milkdown/kit/plugin/history'
import { undoDepth } from '@milkdown/kit/prose/history'
import { listener, listenerCtx } from '@milkdown/kit/plugin/listener'
import { $prose, $view, callCommand, getMarkdown, replaceAll } from '@milkdown/kit/utils'
import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import type { EditorState, Transaction } from '@milkdown/kit/prose/state'
import type { Mapping } from '@milkdown/kit/prose/transform'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { EditorView } from '@milkdown/kit/prose/view'
import { DOMSerializer } from '@milkdown/kit/prose/model'
import type { Node, ResolvedPos } from '@milkdown/kit/prose/model'
import { selectionHas, selectionLink } from './caret'
import type { Person } from './library'
import type { LinkedTodo } from './links'
import { dueTag, listTitle } from './links'
import type { Suggestion } from './suggestions'
import { apply, kindOf } from './suggestions'
import type { Tracked } from './track'
import { readable, track } from './track'
import type { TypedOn } from './todolines'
import { todoSource } from './todolines'
import type { BlockKind, Format, Formatting } from './format'
import { TURNS, slashQuery } from './format'
import type { MenuKey } from './linemenu'
import type { PageLink } from './pagelinks'
import { addressIn, atQuery } from './pagelinks'

/**
 * The free room the line with the caret keeps when the page scrolls along with the typing: over the review bar and the
 * phone's row of formatting keys at the bottom, and under the phone's bar and the note at the top.
 */
const ROOM = { top: 64, right: 0, bottom: 110, left: 0 }

const props = defineProps<{
  markdown: string
  /** Which showing of a page this editor is for: the app tells it from the one of the page before. */
  turn?: number
  suggestions: Suggestion[]
  people: Person[]
  /** The suggestion whose popover is open, drawn a little stronger. */
  active?: string
  /** Loads a picture stored in Hypersona and answers an address the page may show, or undefined. */
  loadImage: (src: string) => Promise<string | undefined>
  /** True while the slash menu or the list under an `@` is open: the arrow keys, Enter and Esc go to it. */
  menuOpen?: boolean
  /** The pages that this one can link to: such a link shows as the page it opens (round v342). */
  pages?: readonly PageLink[]
  /** The address of Folio Docs, which a copied link to a page starts with. */
  docs?: string
  /** The to-dos of Folio Tasks, read live: a to-do line that links to one shows and ticks as it is there (round v56). */
  todos?: LinkedTodo[]
  /** Tells the address of a to-do from that of a page or a person. Without it, as in someone else's page, any address in the service is one. */
  isTodo?: (address: string) => boolean
  /** The titles of the Folio Tasks lists, by container, once they were read. */
  lists?: Map<string, string>
  /** True once the to-dos were read, or could not be: until then a linked line says nothing about where it is. */
  todosRead?: boolean
  /** Someone else's page, to read: nothing in it can be changed, and a link of theirs opens beside Folio. */
  readOnly?: boolean
  /** The service's address: a to-do line is a link to a to-do stored there. */
  base?: string
  /** The block whose menu is open, which the editor follows while the page changes. */
  menu?: BlockMenuFor
}>()

const emit = defineEmits<{
  /** The editor is made and shows the page. */
  ready: []
  /** The person changed the page. Never sent for opening a page. */
  change: [markdown: string]
  /** The page has other words than a moment ago. `change` tells which ones, at the first pause in the typing. */
  words: []
  /** The person clicked a tracked change. */
  select: [suggestion: Suggestion]
  /** An `@` was typed: where it is and the letters after it. Undefined once the caret is no longer behind it. */
  at: [at: { rect: DOMRect, query: string } | undefined]
  /** The person pressed a link to another page; `aside` when they asked for a new tab. */
  openPage: [page: string, aside: boolean]
  /** Every suggestion whose text is no longer in the page, each time the page or the suggestions change. */
  stale: [suggestions: Suggestion[]]
  /** What the selection is now, for the formatting controls: undefined when the editor has no focus. */
  formatting: [state: Formatting | undefined]
  /** A paragraph that holds only `/` and a filter: where it is and the filter. Undefined once it is not. */
  slash: [at: { rect: DOMRect, query: string } | undefined]
  /** A key for the open menu. */
  menuKey: [key: MenuKey]
  /**
   * The person typed or changed a to-do line that is no to-do yet, and left it: its text, to add it to Folio Tasks, and
   * a key that finds the line again for `linkLine`, whatever its text is by then.
   */
  typedTodo: [text: string, line: string]
  /** The person ticked a to-do line, or took the tick off. */
  tick: [todo: string, done: boolean]
  /** The person opened the menu of a to-do line. */
  todoMenu: [todo: string, at: DOMRect]
  /** The person asked for the menu of a block, or that block is elsewhere after a change; undefined when it is gone. */
  blockMenu: [block: BlockMenuFor | undefined]
  /** The headings of the page, when they changed. */
  outline: [parts: Part[]]
}>()

const root = ref<HTMLElement>()
let editor: Editor | undefined
const key = new PluginKey<Tracked[]>('folio-track')

function view(): EditorView | undefined {
  return editor?.action(ctx => ctx.get(editorViewCtx))
}

function blockOf(state: EditorState, pos: number): { from: number, to: number } | undefined {
  const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size))
  if ($pos.depth === 0) {
    const before = $pos.nodeBefore
    return before === null ? undefined : { from: pos - before.nodeSize, to: pos }
  }
  return { from: $pos.before(1), to: $pos.after(1) }
}

/**
 * The block handle (round v126): beside the block under the pointer, a + that adds a line below it and opens the slash
 * menu, and a grip that drags the block up or down (Milkdown's block plugin moves it) and opens its menu. Not on a
 * phone, which has no pointer to rest on a block; there the slash menu and the phone row do the same.
 */
function blockHandle(ctx: import('@milkdown/kit/ctx').Ctx) {
  const handle = document.createElement('div')
  handle.className = 'block-handle'
  handle.setAttribute('data-show', 'false')
  const add = document.createElement('button')
  add.type = 'button'
  add.className = 'block-add'
  add.setAttribute('aria-label', 'Add a block below')
  add.title = 'Add a block below'
  add.innerHTML = iconMarkup('plus')
  const grip = document.createElement('button')
  grip.type = 'button'
  grip.className = 'block-grip'
  grip.setAttribute('aria-label', 'Move or change this block')
  grip.setAttribute('aria-haspopup', 'menu')
  grip.title = 'Drag to move, click for more'
  // Both are for the pointer, which shows them: on the keyboard it is Cmd or Ctrl and /.
  add.tabIndex = grip.tabIndex = -1
  grip.innerHTML = iconMarkup('grip')
  handle.append(add, grip)
  const provider = new BlockProvider({ ctx, content: handle, getOffset: () => 6, getPlacement: () => 'left-start' })
  add.addEventListener('mousedown', event => event.preventDefault())
  add.addEventListener('click', () => {
    const active = provider.active
    const v = ctx.get(editorViewCtx)
    if (active === null) return
    const after = active.$pos.pos + active.node.nodeSize
    const paragraph = v.state.schema.nodes.paragraph!.create(null, v.state.schema.text('/'))
    const tr = v.state.tr.insert(after, paragraph)
    v.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 2)).scrollIntoView())
    v.focus()
  })
  grip.addEventListener('click', () => {
    const { active } = provider
    if (active !== null) askMenu(ctx.get(editorViewCtx), active.$pos.pos, grip.getBoundingClientRect())
  })
  return { update: () => provider.update(), destroy: () => provider.destroy() }
}

/** Where the block at `pos` can move to. */
const ways = (state: EditorState, pos: number) => ({ up: move(state, pos, 'up') !== undefined, down: move(state, pos, 'down') !== undefined })

/** Asks for the menu of the block that starts at `pos`, with what can be done with it. */
function askMenu(v: EditorView, pos: number, at: DOMRect): void {
  const { state } = v
  const node = state.doc.nodeAt(pos)
  if (node === null) return
  const kind = kindAt(state.doc, pos)
  const turns: TurnKind[] = kind === undefined ? [] : TURNS.map(each => each.kind).filter(each => each !== 'codeblock' || each === kind || !holdsMore(node))
  v.dispatch(state.tr.setMeta(asked, { pos }))
  emit('blockMenu', { pos, at, ...(kind === undefined ? {} : { kind }), turns, ...ways(state, pos) })
}

/** Where the block whose menu was asked for starts now: the page may change under the open menu, by a save on another device. */
const asked = new PluginKey<number | undefined>('folio-block-menu')
const following = $prose(() => new Plugin<number | undefined>({
  key: asked,
  state: {
    init: () => undefined,
    apply: (tr, pos, old) => {
      const now = tr.getMeta(asked) as { pos?: number } | undefined
      if (now !== undefined) return now.pos
      return pos === undefined || !tr.docChanged ? pos : follow(old.doc, pos, tr)
    },
  },
  view: () => ({
    update: ({ state }, before) => {
      if (props.menu === undefined || before.doc.eq(state.doc)) return
      const pos = asked.getState(state)
      emit('blockMenu', pos === undefined ? undefined : { ...props.menu, pos, ...ways(state, pos) })
    },
  }),
}))

/**
 * Does what the menu of a block says, on the block at `pos` or the one the caret is in. Answers false when it cannot.
 * With `away` the focus stays where it is: in the panel that took the place of a phone's keyboard.
 */
function onBlock(action: BlockAction, pos?: number, away = false): boolean {
  const v = view()
  if (v === undefined) return false
  const at = pos ?? blockAt(v.state)
  const tr = at === undefined ? undefined : act(v.state, at, action)
  if (!away) v.focus()
  if (tr === undefined) return false
  // The menu did its work: it follows the block no longer.
  v.dispatch(tr.setMeta(asked, {}))
  return true
}

/** Goes to a heading of the page. */
function goTo(pos: number): void {
  const heading = view()?.nodeDOM(pos)
  if (heading instanceof HTMLElement) heading.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/** Tells the headings of the page, when they are not what they were. */
let told = '[]'
function tellOutline(doc: Node): void {
  const parts: Part[] = []
  doc.forEach((node, pos) => {
    const text = node.type.name === 'heading' ? node.textContent.trim() : ''
    if (text !== '') parts.push({ text, level: Number(node.attrs.level), pos })
  })
  const now = JSON.stringify(parts)
  if (now === told) return
  told = now
  emit('outline', parts)
}

/** Blocks drawn while the editor was still being made, filled once it is there. */
const unfilled: (() => void)[] = []

function renderMarkdown(markdown: string): HTMLElement {
  const box = document.createElement('div')
  box.className = 'tc-ins-block'
  box.contentEditable = 'false'
  const fill = () => editor!.action((ctx) => {
    const parsed = ctx.get(parserCtx)(markdown) as Node
    box.append(DOMSerializer.fromSchema(ctx.get(schemaCtx)).serializeFragment(parsed.content))
  })
  if (editor === undefined) unfilled.push(fill)
  else fill()
  return box
}

function decorations(state: EditorState): DecorationSet {
  const tracked = key.getState(state) ?? []
  const found: Decoration[] = []
  for (const t of tracked) {
    const id = t.suggestion.id
    const active = props.active === id ? ' tc-active' : ''
    const attrs = { 'data-suggestion': id }
    if (t.blockAt !== undefined) {
      found.push(Decoration.widget(t.blockAt, () => {
        const box = renderMarkdown(t.suggestion.after ?? '')
        box.setAttribute('data-suggestion', id)
        box.className += active
        return box
      }, { side: 1, key: `${id}:${t.suggestion.after}${active}` }))
      continue
    }
    if (t.to > t.from) found.push(Decoration.inline(t.from, t.to, { class: `tc-del${active}`, ...attrs }))
    if (kindOf(t.suggestion) !== 'remove') {
      found.push(Decoration.widget(t.to, () => {
        const span = document.createElement('ins')
        span.className = `tc-ins${active}`
        span.contentEditable = 'false'
        span.setAttribute('data-suggestion', id)
        span.textContent = `${t.to > t.from ? ' ' : ''}${readable(t.suggestion.after ?? '')}`
        return span
      }, { side: 1, key: `${id}:${t.suggestion.after}${active}` }))
    }
    const block = blockOf(state, t.from)
    if (block !== undefined) found.push(Decoration.node(block.from, block.to, { class: 'tc-changed' }))
  }
  // A link to a person the app knows is a mention.
  const people = new Set(props.people.map(p => p.id))
  state.doc.descendants((node, pos) => {
    if (!node.isText) return true
    const link = node.marks.find(mark => mark.type.name === 'link')
    if (link !== undefined && people.has(String(link.attrs.href))) {
      found.push(Decoration.inline(pos, pos + node.nodeSize, { class: 'mention' }))
    }
    return false
  })
  found.push(...pageLinks(state.doc))
  found.push(...todoDecorations(state))
  if (props.readOnly) found.push(...closedLinks(state.doc))
  return DecorationSet.create(state.doc, found)
}

/**
 * No key reaches the editor of a page to read. `editable` alone does not do it: on Android a plugin of Milkdown hands Enter
 * to the keymap itself, which would split a line on the screen.
 */
const READ_ONLY = { editable: () => false, handleDOMEvents: { keydown: () => true } }

/** The page a link opens in Folio, when it is one this page can link to. */
function pageIn(href: string): PageLink | undefined {
  const address = addressIn(href, props.docs)
  return props.pages?.find(page => page.id === address)
}

/** True for a link to a page, also to one that is gone by now: an address in the service that is no person and no to-do. */
function isPage(href: string): boolean {
  if (pageIn(href) !== undefined) return true
  return props.isTodo !== undefined && href.startsWith(`${props.base}/`) && !props.people.some(p => p.id === href) && !props.isTodo(href)
}

/**
 * A link to another page shows with that page's icon. A link can be cut in parts, where some of its words are bold: the
 * icon stands before the first one.
 */
function pageLinks(doc: Node): Decoration[] {
  const found: Decoration[] = []
  doc.descendants((node, pos, parent, index) => {
    const href = linkOf(node)
    const page = href === undefined ? undefined : pageIn(href)
    if (page === undefined) return
    const before = index > 0 ? parent?.child(index - 1) : undefined
    const after = parent?.maybeChild(index + 1)
    const first = before == null || linkOf(before) !== href
    const last = after == null || linkOf(after) !== href
    const icon = first ? page.icon === undefined ? { 'data-page': '' } : { 'data-page': page.icon } : {}
    found.push(Decoration.inline(pos, pos + node.nodeSize, { class: `page-chip${first ? ' first' : ''}${last ? ' last' : ''}`, ...icon }))
  })
  return found
}

/** Where a piece of text links to. */
function linkOf(node: Node): string | undefined {
  const link = node.isText ? node.marks.find(mark => mark.type.name === 'link') : undefined
  return link === undefined ? undefined : String(link.attrs.href)
}

/** Links to things in the other person's Hypersona, which this person cannot open: they read as plain words. */
function closedLinks(doc: Node): Decoration[] {
  const found: Decoration[] = []
  doc.descendants((node, pos) => {
    const link = node.isText ? node.marks.find(mark => mark.type.name === 'link') : undefined
    if (link !== undefined && !opensOutside(String(link.attrs.href))) found.push(Decoration.inline(pos, pos + node.nodeSize, { class: 'closed-link' }))
  })
  return found
}

/** A link of someone else's page that may open: a web page or a mail address, and nothing in their Hypersona. */
function opensOutside(href: string): boolean {
  return /^(?:https?:\/\/|mailto:)/i.test(href) && (props.base === undefined || !href.toLowerCase().startsWith(`${props.base.toLowerCase()}/p/`))
}

/** A press on a link in someone else's page. The browser never follows it by itself: the address is theirs. */
function followOutside(event: Event): boolean {
  const href = (event.target as Element | null)?.closest?.('a[href]')?.getAttribute('href')
  if (href === null || href === undefined) return false
  event.preventDefault()
  if (opensOutside(href)) window.open(href, '_blank', 'noopener,noreferrer')
  return true
}

/**
 * The to-do a task list item belongs to: its text links to exactly one address that is a to-do's.
 * The link covers the whole text once the person leaves the line; while they change it, part of it is enough.
 */
function linkedTodo(item: Node): string | undefined {
  const paragraph = item.firstChild
  if (paragraph === null || paragraph.type.name !== 'paragraph' || props.base === undefined) return undefined
  const isTodo = props.isTodo ?? (address => address.startsWith(`${props.base}/`))
  const found = new Set<string>()
  paragraph.descendants((child) => {
    const link = child.isText ? child.marks.find(mark => mark.type.name === 'link') : undefined
    const href = link === undefined ? undefined : String(link.attrs.href)
    if (href !== undefined && isTodo(href)) found.add(href)
    return true
  })
  return found.size === 1 ? [...found][0] : undefined
}

interface FirstLine { text: string, start: number, size: number }

/**
 * What a to-do line says up to its first line break, with where that starts in its paragraph and its size there. Only this
 * is the to-do's name and its link, as the page's Markdown has the rest on a line of its own (HYP-477). Breaks before any
 * words are passed over. A line end inside the link is no such break: a name with one, from another app, was written
 * like that before.
 */
function firstLine(item: Node): FirstLine {
  const paragraph = item.firstChild
  if (paragraph === null || paragraph.type.name !== 'paragraph') return { text: '', start: 0, size: 0 }
  let text = ''
  let start = 0
  let size = 0
  for (let at = 0; at < paragraph.childCount; at++) {
    const child = paragraph.child(at)
    const isBreak = child.type.name === 'hardbreak'
    if (isBreak && !(child.attrs.isInline === true && child.marks.some(mark => mark.type.name === 'link'))) {
      if (size > 0) break
      start += child.nodeSize
      continue
    }
    text += isBreak ? '\n' : child.textContent
    size += child.nodeSize
  }
  return { text, start, size }
}

/**
 * The parts of a line that the link to its to-do goes around, by where they start and end in the paragraph: all of it up
 * to a line break, without the links to other pages in between, which stay what they are.
 */
function ownWords(item: Node): { from: number, to: number }[] {
  const { start, size } = firstLine(item)
  const parts: { from: number, to: number, text: string }[] = []
  let open = false
  item.firstChild?.forEach((child, offset) => {
    if (offset < start || offset >= start + size) return
    const href = linkOf(child)
    if (href !== undefined && isPage(href)) {
      open = false
      return
    }
    if (!open) parts.push({ from: offset, to: offset, text: '' })
    open = true
    const part = parts.at(-1)!
    part.to = offset + child.nodeSize
    part.text += child.textContent
  })
  return parts.filter(part => part.text.trim() !== '')
}

/** True when the link to the to-do covers all of the line's words up to a line break, and nothing after that. */
function wholeLine(item: Node, todo: string): boolean {
  const { text, start, size } = firstLine(item)
  const own = ownWords(item)
  // Only spaces before the break: without the link after it the line would lose its to-do.
  if (text.trim() === '') return true
  let whole = true
  item.firstChild?.forEach((child, offset) => {
    const linked = child.marks.some(mark => mark.type.name === 'link' && String(mark.attrs.href) === todo)
    const words = own.some(part => offset >= part.from && offset < part.to)
    if (offset < start + size ? words && child.isText && !linked : linked) whole = false
  })
  return whole
}

/** Puts the link to the to-do around the words of the line at `pos`, up to a line break, in place of the links there. */
function linkWhole(state: EditorState, pos: number, todo: string): import('@milkdown/kit/prose/state').Transaction {
  const node = state.doc.nodeAt(pos)!
  const from = pos + 2
  const link = state.schema.marks.link!.create({ href: todo })
  const tr = state.tr.removeMark(from + firstLine(node).start, from + node.firstChild!.content.size, link)
  for (const part of ownWords(node)) tr.removeMark(from + part.from, from + part.to, link.type).addMark(from + part.from, from + part.to, link)
  return tr
}

/** Every task list item in the page, with where it starts. */
function taskItems(doc: Node): { pos: number, node: Node }[] {
  const items: { pos: number, node: Node }[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'code_block') return false
    if (node.type.name === 'list_item' && node.attrs.checked != null) items.push({ pos, node })
    return true
  })
  return items
}

/** The task list item the caret is in, by where it starts. */
function taskItemAt(state: EditorState): number | undefined {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'list_item') return node.attrs.checked != null ? $from.before(depth) : undefined
  }
  return undefined
}

/**
 * How to-do lines look (round v56): a line that is a Folio Tasks to-do has the round tick of Tasks, its due date and its
 * list after the text, and a menu; it ticks as the to-do is. A line that is no to-do yet keeps a square box, and says so
 * once the caret is elsewhere.
 */
function todoDecorations(state: EditorState): Decoration[] {
  const found: Decoration[] = []
  const todos = new Map((props.todos ?? []).map(todo => [todo.id, todo]))
  const here = taskItemAt(state)
  for (const { pos, node } of taskItems(state.doc)) {
    const paragraph = node.firstChild
    if (paragraph === null || paragraph.type.name !== 'paragraph') continue
    const end = pos + 1 + paragraph.nodeSize - 1
    // The tags go after the line's paragraph, not in it: a widget at the end of the text takes End and the caret there.
    const after = pos + 1 + paragraph.nodeSize
    const iri = linkedTodo(node)
    if (iri === undefined) {
      found.push(Decoration.node(pos, pos + node.nodeSize, { class: 'todo-line todo-plain' }))
      if (!props.readOnly && pos !== here && paragraph.textContent.trim() !== '') {
        found.push(Decoration.widget(after, () => meta([['todo-not-yet', 'Not in Tasks yet']]), { side: -1, key: 'not-yet', ignoreSelection: true }))
      }
      continue
    }
    const todo = todos.get(iri)
    const done = todo?.done ?? node.attrs.checked === true
    found.push(Decoration.node(pos, pos + node.nodeSize, { 'class': `todo-line todo-linked${done ? ' todo-done' : ''}`, 'data-todo': iri, 'data-done': String(done) }))
    found.push(Decoration.inline(pos + 1, end, { class: 'todo-link' }))
    if (!props.todosRead) continue
    const parts: [string, string][] = []
    if (todo === undefined) parts.push(['todo-gone', 'Not shared with Folio'])
    else {
      if (todo.due !== undefined && !todo.done) {
        const tag = dueTag(todo.due)
        parts.push([`due-tag ${tag.tone}`, tag.label])
      }
      if (props.lists !== undefined) parts.push(['todo-list', listTitle(todo, props.lists)])
    }
    const key = `${iri}:${parts.map(p => p.join('=')).join('|')}`
    found.push(Decoration.widget(after, () => meta(parts, todo === undefined ? undefined : iri), { side: -1, key, ignoreSelection: true }))
  }
  return found
}

/** What shows after a to-do line's text: tags, and the menu button of a to-do. */
function meta(parts: [string, string][], menuFor?: string): HTMLElement {
  const box = document.createElement('span')
  box.className = 'todo-meta'
  box.contentEditable = 'false'
  for (const [className, text] of parts) {
    const span = document.createElement('span')
    span.className = className
    if (className === 'todo-list') {
      const glyph = document.createElement('span')
      glyph.className = 'list-glyph'
      glyph.setAttribute('aria-hidden', 'true')
      span.append(glyph)
    }
    span.append(text)
    box.append(span)
  }
  if (menuFor !== undefined) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'todo-menu-button'
    button.setAttribute('aria-label', 'To-do menu')
    button.setAttribute('data-todo-menu', menuFor)
    button.innerHTML = iconMarkup('more')
    box.append(button)
  }
  return box
}

/** Marks a change Docs makes to keep to-do lines as their to-dos are: it is not the person typing in the line. */
const syncing = 'folio-todo-sync'

interface Leaving {
  /** The task list item the caret is in. */
  item?: number | undefined
  /** True once the person changed the page while the caret was in that item. */
  edited: boolean
  /** The item the caret just left after changing it. */
  left?: number | undefined
  /** Lines being added to Folio Tasks, by key, where they are now: the key finds a line whose text changed since. */
  adding: ReadonlyMap<string, number>
  /** The line just left that became one of `adding`, to report once. */
  added?: { key: string, text: string } | undefined
}

const lineKey = new PluginKey<Leaving>('folio-todo-lines')
/** Meta of the change that ends the adding of one line, linked or not: its key. */
const addedKey = new PluginKey('folio-todo-added')
/** Meta that brings back lines whose to-do was still on its way when the page was left: their keys and texts. */
const stillKey = new PluginKey('folio-todo-still')

/** The text of a to-do line that is no to-do yet, when the person typed one there. */
function typedAt(state: EditorState, pos: number): string | undefined {
  const node = state.doc.nodeAt(pos)
  if (node === null || node.type.name !== 'list_item' || node.attrs.checked == null || linkedTodo(node) !== undefined) return undefined
  // A line that is only a link to a page is no to-do: there are no words to tie to one.
  return ownWords(node).length === 0 ? undefined : firstLine(node).text.trim()
}

/**
 * Notices when the person leaves a to-do line they typed or changed, so the page can add it to Folio Tasks (Laurens,
 * 20 Nov 2026: lines the person types in Docs, never lines an agent wrote until the person edits them).
 */
const todoLines = $prose(() => new Plugin<Leaving>({
  key: lineKey,
  state: {
    init: () => ({ edited: false, adding: new Map() }),
    apply: (tr, value, _old, state) => {
      const mapped = value.item === undefined || tr.mapping.mapResult(value.item).deleted ? undefined : tr.mapping.map(value.item)
      const typed = tr.docChanged && tr.getMeta(syncing) !== true
      const now = taskItemAt(state)
      // A line being added keeps its key while the person types in it or around it; a line deleted drops it.
      const adding = new Map<string, number>()
      const done = tr.getMeta(addedKey) as string | undefined
      for (const [key, pos] of value.adding) {
        const result = tr.mapping.mapResult(pos)
        if (!result.deleted && key !== done) adding.set(key, result.pos)
      }
      for (const [key, text] of tr.getMeta(stillKey) as [string, string][] | undefined ?? []) {
        if (adding.has(key)) continue
        const taken = [...adding.values()]
        const line = taskItems(state.doc).find(({ pos }) => !taken.includes(pos) && typedAt(state, pos) === text)
        if (line !== undefined) adding.set(key, line.pos)
      }
      let next: Omit<Leaving, 'adding'>
      if (tr.getMeta(lineKey) === 'blur') next = { item: now, edited: false, left: value.edited ? mapped : undefined }
      else if (now !== undefined && now === mapped) next = { item: now, edited: value.edited || typed }
      // The caret is in another line now. A change that put it there (Enter, or making a line a to-do) counts for it.
      else next = { item: now, edited: typed && now !== undefined, left: value.edited ? mapped : undefined }
      const text = next.left === undefined ? undefined : typedAt(state, next.left)
      if (next.left === undefined || text === undefined || [...adding.values()].includes(next.left)) return { ...next, adding }
      // Left again while it is being added: it is the same line, so the same to-do.
      const key = crypto.randomUUID()
      adding.set(key, next.left)
      return { ...next, adding, added: { key, text } }
    },
  },
  view: () => {
    let reported: Leaving | undefined
    return {
      update: (v) => {
        const value = lineKey.getState(v.state)
        if (value === undefined || value === reported || value.left === undefined) return
        reported = value
        if (value.added !== undefined) {
          emit('typedTodo', value.added.text, value.added.key)
          return
        }
        // A line that is being added already: `linkLine` links it once its to-do is stored.
        if (typedAt(v.state, value.left) !== undefined) return
        // A to-do line the person renamed: the link covers its new text again, so the to-do takes that name.
        const node = v.state.doc.nodeAt(value.left)
        const todo = node === null ? undefined : linkedTodo(node)
        if (node === null || todo === undefined || wholeLine(node, todo)) return
        const { left } = value
        setTimeout(() => {
          const now = v.state.doc.nodeAt(left)
          if (now !== null && linkedTodo(now) === todo) quietly(v, linkWhole(v.state, left, todo))
        }, 0)
      },
    }
  },
  props: {
    handleDOMEvents: {
      blur: (v) => {
        setTimeout(() => {
          if (!v.isDestroyed && !v.hasFocus() && !inControls()) leaveLine()
        }, 0)
        return false
      },
    },
  },
}))

const tracking = $prose(() => new Plugin<Tracked[]>({
  key,
  state: {
    init: (_, state) => track(state.doc, props.suggestions),
    apply: (tr, old, _, state) => (tr.docChanged || tr.getMeta(key) ? track(state.doc, props.suggestions) : old),
  },
  props: {
    decorations,
    handleDOMEvents: {
      auxclick: (_, event) => props.readOnly === true && followOutside(event),
      click(v, event) {
        if (props.readOnly) return followOutside(event)
        const target = (event.target as HTMLElement | null)?.closest('[data-suggestion]')
        if (target) {
          const id = target.getAttribute('data-suggestion')
          const found = props.suggestions.find(s => s.id === id)
          if (found) emit('select', found)
          return false
        }
        const link = (event.target as HTMLElement | null)?.closest('a[href]')
        const linked = link == null ? undefined : pageIn(link.getAttribute('href')!)
        // A press with Ctrl or Cmd chose the whole paragraph before the click came, which asks for a new tab all the same.
        const aside = event.metaKey || event.ctrlKey
        if (linked !== undefined && (aside || v.state.selection.empty)) {
          emit('openPage', linked.id, aside)
          event.preventDefault()
          return true
        }
        const menu = (event.target as HTMLElement | null)?.closest('[data-todo-menu]')
        if (menu) {
          emit('todoMenu', menu.getAttribute('data-todo-menu')!, menu.getBoundingClientRect())
          event.preventDefault()
          return true
        }
        // A tick of a to-do in the page: clicking the box before the text checks or unchecks it. A line that is a Folio
        // Tasks to-do ticks the to-do, and the line follows it.
        const item = (event.target as HTMLElement | null)?.closest('li[data-item-type="task"]') as HTMLElement | null
        if (item && event.clientX < item.getBoundingClientRect().left + 28) {
          const todo = item.getAttribute('data-todo')
          if (todo !== null) {
            emit('tick', todo, item.getAttribute('data-done') !== 'true')
            event.preventDefault()
            return true
          }
          const pos = v.posAtDOM(item, 0)
          const $pos = v.state.doc.resolve(pos)
          for (let depth = $pos.depth; depth > 0; depth--) {
            const node = $pos.node(depth)
            if (node.type.name === 'list_item' && node.attrs.checked != null) {
              v.dispatch(v.state.tr.setNodeMarkup($pos.before(depth), undefined, { ...node.attrs, checked: !node.attrs.checked }))
              event.preventDefault()
              return true
            }
          }
        }
        return false
      },
    },
    handleKeyDown(v, event) {
      if (props.readOnly) return false
      if (props.menuOpen && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(event.key)) {
        emit('menuKey', event.key as MenuKey)
        event.preventDefault()
        return true
      }
      if ((event.metaKey || event.ctrlKey) && event.key === '/') {
        const pos = blockAt(v.state)
        const at = v.coordsAtPos(v.state.selection.from)
        if (pos !== undefined) askMenu(v, pos, new DOMRect(at.left, at.top, 1, at.bottom - at.top))
        event.preventDefault()
        return true
      }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        onBlock(event.key === 'ArrowUp' ? 'up' : 'down')
        event.preventDefault()
        return true
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        linkAsked.value++
        event.preventDefault()
        return true
      }
      return false
    },
  },
}))

/** Tells the page what the selection is after every change, for the toolbar and the slash menu. */
const watching = $prose(() => new Plugin({
  view: () => ({
    update: (v, before) => {
      if (!before.doc.eq(v.state.doc)) emit('words')
      tellOutline(v.state.doc)
      if (!v.hasFocus()) {
        // The link field has the focus, or a save changed the page meanwhile: the controls stay as they are. A panel in
        // place of the keyboard shows what the caret, drawn in the page, now is in.
        if (inControls()) {
          if (heldKey.getState(v.state) === true) emit('formatting', formattingOf(v))
          return
        }
        emit('formatting', undefined)
        emit('slash', undefined)
        return
      }
      // A row or column of a table, or a whole block by its grip, is selected: its own menu shows, not the formatting bar.
      const { selection } = v.state
      emit('formatting', selection instanceof CellSelection || (selection instanceof NodeSelection && selection.node.isBlock) ? undefined : formattingOf(v))
      const { $from, empty } = v.state.selection
      const query = empty && $from.parent.type.name === 'paragraph' && $from.parentOffset === $from.parent.content.size ? slashQuery($from.parent.textContent) : undefined
      if (query === undefined) {
        emit('slash', undefined)
        return
      }
      const at = v.coordsAtPos(v.state.selection.from)
      emit('slash', { rect: new DOMRect(at.left, at.top, 1, at.bottom - at.top), query })
    },
  }),
  props: {
    // A line that holds only `/` says what to do next, as the frame draws it.
    decorations: (state) => {
      const { $from, empty } = state.selection
      if (!empty || $from.parent.type.name !== 'paragraph' || $from.parent.textContent !== '/') return null
      const hint = document.createElement('span')
      hint.className = 'slash-placeholder'
      hint.textContent = 'Type to filter'
      return DecorationSet.create(state.doc, [Decoration.widget(state.selection.from, hint, { side: 1 })])
    },
    handleDOMEvents: {
      blur: (v) => {
        // A click in the toolbar takes the focus for a moment; the toolbar keeps its last state while it does.
        setTimeout(() => {
          if (!v.hasFocus() && !inControls()) {
            emit('formatting', undefined)
            emit('slash', undefined)
          }
        }, 0)
        return false
      },
    },
  },
}))

/** True while the focus is in the formatting controls, which belong to the page. */
const inControls = () => document.activeElement?.closest('.format-bar, .slash-menu, .typing-bar') != null

/** Where the `@` stands that the person is typing after, until the caret leaves those words or they close the list. */
const atKey = new PluginKey<number | undefined>('folio-at')
/**
 * An `@` is on its way into the page: an `@` that was there before opens nothing when the caret comes by. Nor does one where
 * no link can be: in code and in the name of a toggle.
 */
let atComes = false
const mentioning = $prose(() => new Plugin<number | undefined>({
  key: atKey,
  state: {
    init: () => undefined,
    apply(tr, old, _, state) {
      if (tr.getMeta(atKey) === 'close') return undefined
      const { $from, empty } = state.selection
      const typed = atComes && tr.docChanged ? $from.pos - 1 : undefined
      if (typed !== undefined) atComes = false
      const start = typed ?? (old === undefined ? undefined : tr.mapping.map(old))
      if (start === undefined || !empty || start < $from.start() || start >= $from.pos || !$from.parent.type.allowsMarkType(state.schema.marks.link!)) return undefined
      // The words from the start of the line, and nothing but words: a picture or a break in between ends it.
      const line = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n')
      return $from.parentOffset === line.length && atQuery(line) !== undefined && line.lastIndexOf('@') === start - $from.start() ? start : undefined
    },
  },
  view: () => ({
    update(v, before) {
      const start = v.hasFocus() || inControls() ? atKey.getState(v.state) : undefined
      if (start === undefined) {
        if (atKey.getState(before) !== undefined || !v.hasFocus()) emit('at', undefined)
        return
      }
      const at = v.coordsAtPos(start)
      emit('at', { rect: new DOMRect(at.left, at.top, 1, at.bottom - at.top), query: atQuery(v.state.doc.textBetween(start, v.state.selection.from)) ?? '' })
    },
  }),
  props: {
    handleTextInput(v, _from, _to, text) {
      atComes = text === '@' && !props.readOnly && !v.state.selection.$from.marks().some(mark => mark.type.name === 'inlineCode')
      return false
    },
    handleDOMEvents: {
      blur: (v) => {
        setTimeout(() => {
          if (!v.isDestroyed && !v.hasFocus() && !inControls()) closeAt()
        }, 0)
        return false
      },
    },
  },
}))

/** A copied link to a page, pasted alone, becomes that page and not its address. It is asked before Milkdown's own paste. */
const pastedPage = $prose(() => new Plugin({
  props: {
    handlePaste(v, event) {
      const page = v.state.selection.empty ? pageIn(event.clipboardData?.getData('text/plain').trim() ?? '') : undefined
      if (page === undefined || props.readOnly || v.state.selection.$from.parent.type.spec.code === true) return false
      insertPage(page)
      return true
    },
  },
}))

/** The list under the `@` goes, and does not come back for that one. */
function closeAt() {
  const v = view()
  if (v !== undefined && atKey.getState(v.state) !== undefined) v.dispatch(v.state.tr.setMeta(atKey, 'close'))
  emit('at', undefined)
}

/** Types an `@` for the person, which opens the list of pages. */
function typeAt() {
  const v = view()
  if (v === undefined) return
  v.focus()
  atComes = true
  v.dispatch(v.state.tr.insertText('@'))
}

/**
 * The caret or the chosen words, drawn in the page while the focus is in a panel or the link field of a phone: the
 * browser draws neither then, and the person would not see what a key is about to change.
 */
const heldKey = new PluginKey<boolean>('folio-held')
const holding = $prose(() => new Plugin<boolean>({
  key: heldKey,
  state: {
    init: () => false,
    apply: (tr, old) => (tr.getMeta(heldKey) as boolean | undefined) ?? old,
  },
  props: {
    decorations: (state) => {
      if (heldKey.getState(state) !== true) return null
      const { from, to, empty } = state.selection
      if (!empty) return DecorationSet.create(state.doc, [Decoration.inline(from, to, { class: 'held-words' })])
      const caret = document.createElement('span')
      caret.className = 'held-caret'
      return DecorationSet.create(state.doc, [Decoration.widget(from, caret, { side: 1, key: 'held-caret' })])
    },
  },
}))

/** Draws the caret while the focus is elsewhere, or stops doing so. */
function hold(on: boolean): void {
  const v = view()
  if (v !== undefined && (heldKey.getState(v.state) === true) !== on) v.dispatch(v.state.tr.setMeta(heldKey, on))
}

/** Scrolls the page when the line typed on is lower than `bottom` on the screen, such as behind the bar of a phone. */
function keepAbove(bottom: number): void {
  const v = view()
  if (v === undefined) return
  const under = v.coordsAtPos(v.state.selection.head).bottom + 12 - bottom
  if (under <= 0) return
  let box = v.dom.parentElement
  while (box !== null && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement
  box?.scrollBy({ top: under })
}

/** The marks and block the selection has, and where it is on the screen. */
function formattingOf(v: EditorView): Formatting {
  const { state } = v
  const { from, to, empty, $from } = state.selection
  const marks = new Set<Format>()
  const names: Record<string, Format> = { strong: 'strong', emphasis: 'emphasis', strike_through: 'strike', inlineCode: 'code', link: 'link' }
  const has = (name: string) => {
    const type = state.schema.marks[name]
    if (type === undefined) return false
    return selectionHas(state, type)
  }
  for (const name of Object.keys(names)) if (has(name)) marks.add(names[name]!)
  let block: BlockKind = 'text'
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    const name = node.type.name
    if (name === 'heading') { block = `h${Math.min(3, Number(node.attrs.level))}` as BlockKind; break }
    if (name === 'code_block') { block = 'codeblock'; break }
    if (name === 'blockquote') { block = 'quote'; break }
    if (name === 'list_item' && node.attrs.checked != null) { block = 'todo'; break }
    if (name === 'bullet_list') { block = 'bullet'; break }
    if (name === 'ordered_list') { block = 'ordered'; break }
  }
  const start = v.coordsAtPos(from)
  const end = v.coordsAtPos(to)
  const rect = new DOMRect(Math.min(start.left, end.left), start.top, Math.abs(end.right - start.left), end.bottom - start.top)
  // The link the selection starts in, so the link field shows its address.
  const link = selectionLink(state)
  const href = link === undefined || !marks.has('link') ? undefined : String(link.attrs.href)
  const pos = blockAt(state)
  const kind = pos === undefined ? undefined : kindAt(state.doc, pos)
  const noCode = pos !== undefined && holdsMore(state.doc.nodeAt(pos)!)
  return { empty, marks: [...marks], block, rect, undo: Number(undoDepth(state)) > 0, noCode, ...(kind === undefined ? {} : { kind }), ...(href === undefined ? {} : { href }) }
}

/** Bumped by Cmd or Ctrl and K, so the page opens the link field. */
const linkAsked = ref(0)
watch(linkAsked, () => {
  const v = view()
  if (v !== undefined) emit('formatting', { ...formattingOf(v), askLink: true })
})

/** Nothing to see: a picture that could not be read leaves a quiet space, not the browser's sign for a broken one. */
const NO_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

const images = $view(imageSchema.node, () => (node) => {
  const img = document.createElement('img')
  img.alt = String(node.attrs.alt ?? '')
  img.title = String(node.attrs.title ?? '')
  img.className = 'page-image loading'
  void props.loadImage(String(node.attrs.src)).then((url) => {
    img.src = url ?? NO_PICTURE
    img.classList.toggle('missing', url === undefined)
    img.classList.remove('loading')
  })
  return { dom: img }
})

onMounted(async () => {
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root.value!)
      ctx.set(defaultValueCtx, props.markdown)
      ctx.update(editorViewOptionsCtx, options => ({ ...options, scrollThreshold: ROOM, scrollMargin: ROOM, ...(props.readOnly ? READ_ONLY : {}) }))
      // A divider is written `---`, as people type it.
      ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, rule: '-' as const }))
      plainTables(ctx)
      // A press in a cell puts the caret there, as everywhere on the page, and does not choose all of its words.
      ctx.update(tableBlockConfig.key, config => ({ ...config, renderButton: type => TABLE_ICONS[type], selectCellOnClick: false }))
      ctx.set(blockSpec.key, props.readOnly ? {} : { view: () => blockHandle(ctx) })
      ctx.get(listenerCtx).markdownUpdated((_, markdown, previous) => {
        if (markdown !== previous) emit('change', markdown)
        reportIfChanged()
      })
    })
    .use(commonmark)
    .use(gfm)
    .use(remarkCallouts)
    .use(calloutSchema)
    .use(remarkToggles)
    .use(toggleTitleSchema)
    .use(toggleSchema)
    .use(toggleView)
    .use(toggleKeys)
    // A change an agent suggests is seen, also in a toggle that is closed.
    .use(toggles(state => (key.getState(state) ?? []).map(t => t.blockAt ?? t.from)))
    .use(drawingView)
    .use(drawingKeys)
    .use(drawings(state => (key.getState(state) ?? []).map(t => t.from)))
    .use(tableKeys)
    .use(tableCells)
    .use(tableBlock)
    .use(pastedPage)
    .use(clipboard)
    .use(block)
    .use(cursor)
    .use(history)
    .use(listener)
    .use(tracking)
    .use(watching)
    .use(holding)
    .use(mentioning)
    .use(images)
    .use(todoLines)
    .use(following)
    .create()
  unfilled.splice(0).forEach(fill => fill())
  retrack()
  tellOutline(view()!.state.doc)
  emit('ready')
})

onBeforeUnmount(() => {
  void editor?.destroy()
})

function report() {
  const v = view()
  if (v === undefined) return
  const placed = new Set((key.getState(v.state) ?? []).map(t => t.suggestion))
  const stale = props.suggestions.filter(s => !placed.has(s))
  emit('stale', stale)
}

/** Finds the suggestions in the page again, and says which no longer fit. */
function retrack() {
  const v = view()
  if (v === undefined) return
  v.dispatch(v.state.tr.setMeta(key, true))
  report()
}

watch(() => [props.suggestions, props.people, props.active, props.todos, props.lists, props.todosRead, props.pages], retrack, { deep: true })
// An edit of the person can take away, or bring back, the text a suggestion is for.
let lastStale = ''
function reportIfChanged() {
  const v = view()
  if (v === undefined) return
  const placed = new Set((key.getState(v.state) ?? []).map(t => t.suggestion))
  const now = props.suggestions.filter(s => !placed.has(s)).map(s => s.id).join('|')
  if (now !== lastStale) {
    lastStale = now
    report()
  }
}

/** Applies a suggestion to the page. Answers false when its text is no longer there. */
function accept(suggestion: Suggestion): boolean {
  const v = view()
  if (v === undefined) return false
  const tracked = (key.getState(v.state) ?? []).find(t => t.suggestion === suggestion)
  if (tracked === undefined) {
    // Not found as the person reads it: try the Markdown itself.
    const current = editor!.action(getMarkdown())
    const applied = apply(current, suggestion)
    if (applied === undefined) return false
    editor!.action(replaceAll(applied))
    return true
  }
  if (tracked.blockAt !== undefined) {
    const parsed = editor!.action(ctx => ctx.get(parserCtx)(suggestion.after ?? '')) as Node
    v.dispatch(v.state.tr.insert(tracked.blockAt, parsed.content))
    return true
  }
  const after = readable(suggestion.after ?? '')
  const tr = after === '' ? v.state.tr.delete(tracked.from, tracked.to) : v.state.tr.insertText(after, tracked.from, tracked.to)
  v.dispatch(tr)
  return true
}

/** Puts a link in place of the `@` and what was typed after it, or at the caret, and goes on after it in plain words. */
function insertNamed(href: string, name: string) {
  const v = view()
  if (v === undefined) return
  const { from } = v.state.selection
  const start = atKey.getState(v.state) ?? from
  const link = v.state.schema.marks.link!.create({ href })
  const tr = v.state.tr.replaceWith(start, from, v.state.schema.text(name, [link])).insertText(' ')
  v.dispatch(tr.removeStoredMark(link.type).setMeta(atKey, 'close'))
  v.focus()
}

/** A mention of a person: their name, linked to their record. */
const insertMention = (person: Person) => insertNamed(person.id, person.name)

/** A link to another page: its title, linked to its address. */
const insertPage = (page: PageLink) => insertNamed(page.id, page.title)

/** Puts a link at the caret. */
function insertLink(href: string, text: string) {
  const v = view()
  if (v === undefined) return
  const link = v.state.schema.marks.link!.create({ href })
  const { from, to } = v.state.selection
  v.dispatch(v.state.tr.replaceWith(from, to, v.state.schema.text(text, [link])).removeStoredMark(link.type))
  v.focus()
}

/** Puts a picture from Hypersona at the caret, by its address. */
function insertImage(src: string, alt: string) {
  const v = view()
  if (v === undefined) return
  const node = v.state.schema.nodes.image!.create({ src, alt })
  v.dispatch(v.state.tr.replaceSelectionWith(node))
  v.focus()
}

/**
 * Applies a format or turns the block the caret is in into another kind. Everything maps to Markdown: CommonMark
 * plus GitHub task lists and strikethrough, so the file stays readable to other apps and agents.
 */
function format(what: Format | BlockKind, href?: string): void {
  if (editor === undefined) return
  const run = <T>(command: { key: import('@milkdown/kit/ctx').SliceType<unknown, string> } | unknown, payload?: T) =>
    editor!.action(callCommand((command as { key: never }).key, payload as never))
  switch (what) {
    case 'strong': run(toggleStrongCommand); break
    case 'emphasis': run(toggleEmphasisCommand); break
    case 'strike': run(toggleStrikethroughCommand); break
    case 'code': run(toggleInlineCodeCommand); break
    case 'link': setLink(href); break
    case 'text': run(turnIntoTextCommand); break
    case 'h1': run(wrapInHeadingCommand, 1); break
    case 'h2': run(wrapInHeadingCommand, 2); break
    case 'h3': run(wrapInHeadingCommand, 3); break
    case 'bullet': run(wrapInBulletListCommand); break
    case 'ordered': run(wrapInOrderedListCommand); break
    case 'todo': run(wrapInBulletListCommand); markTodo(); break
    case 'quote': run(wrapInBlockquoteCommand); break
    case 'codeblock': run(createCodeBlockCommand); break
  }
  const v = view()
  v?.focus()
  // The address was typed in the bar, so the page had no focus and said nothing of the link that it has now.
  if (what === 'link' && v !== undefined) emit('formatting', formattingOf(v))
}

/**
 * Puts in a block that is no kind of text: a table of three columns with a heading row and two rows (round v126), a
 * divider, or a callout or a toggle around the line the caret is on.
 */
function insertBlock(what: 'table' | 'divider' | 'callout' | 'toggle', kind: CalloutKind = 'note'): void {
  if (editor === undefined) return
  if (what === 'table') editor.action(callCommand(insertTableCommand.key, { row: 3, col: 3 }))
  else if (what === 'divider') editor.action(callCommand(insertHrCommand.key))
  else if (what === 'toggle') onBlock({ turn: 'toggle' })
  else {
    const v = view()
    const type = v?.state.schema.nodes.callout
    if (v !== undefined && type !== undefined) wrapIn(type, { kind })(v.state, v.dispatch)
  }
  view()?.focus()
}

/** Makes what the person types on another kind, and text again when it already is that kind. The caret stays. */
function turnTo(kind: TurnKind): void {
  const v = view()
  if (v === undefined) return
  const at = blockAt(v.state)
  const now = at === undefined ? undefined : kindAt(v.state.doc, at)
  const tr = turnTyped(v.state, now === kind ? 'text' : kind)
  if (tr !== undefined) v.dispatch(tr)
  v.focus()
}

/** Puts a new block in: on the empty line the caret is on, or under the line it is on. */
function addBlock(what: TurnKind | 'table' | 'divider'): void {
  const v = view()
  if (v === undefined) return
  const line = lineUnder(v.state)
  if (line !== undefined) v.dispatch(line)
  if (what === 'table' || what === 'divider') insertBlock(what)
  else {
    const at = blockAt(v.state)
    if (at !== undefined && kindAt(v.state.doc, at) !== what) turnTo(what)
  }
  v.focus()
}

/** Changes the kind of the callout the caret is in. */
function setCallout(kind: CalloutKind): void {
  const v = view()
  if (v === undefined) return
  const { $from } = v.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'callout') {
      v.dispatch(v.state.tr.setNodeAttribute($from.before(depth), 'kind', kind))
      return
    }
  }
}

/** Where the link the selection starts in begins and ends, when it starts in one. */
function linkAround(state: EditorState): { from: number, to: number } | undefined {
  const type = state.schema.marks.link
  if (type === undefined) return undefined
  const { from, to, empty } = state.selection
  const $at = state.doc.resolve(empty ? from : Math.min(from + 1, to))
  const href = selectionLink(state)?.attrs.href as string | undefined
  if (href === undefined) return undefined
  const parent = $at.parent
  const same = (index: number) => parent.child(index).marks.some(mark => mark.type === type && mark.attrs.href === href)
  let first = $at.index()
  // At the end of a link the position counts as the next child: the link is the one before it.
  if (first >= parent.childCount || !same(first)) first -= 1
  if (first < 0 || !same(first)) return undefined
  let last = first
  while (first > 0 && same(first - 1)) first -= 1
  while (last < parent.childCount - 1 && same(last + 1)) last += 1
  let start = $at.start()
  for (let i = 0; i < first; i++) start += parent.child(i).nodeSize
  let end = start
  for (let i = first; i <= last; i++) end += parent.child(i).nodeSize
  return { from: start, to: end }
}

/** Puts a link on the selection, or takes it off when `href` is empty. */
function setLink(href: string | undefined) {
  const v = view()
  if (v === undefined) return
  const type = v.state.schema.marks.link!
  let { from, to } = v.state.selection
  // A caret or a selection inside a link stands for the whole link: Save changes its address, Remove takes it off.
  const whole = linkAround(v.state)
  if (whole !== undefined) {
    from = Math.min(from, whole.from)
    to = Math.max(to, whole.to)
  }
  if (href === undefined || href === '') {
    v.dispatch(v.state.tr.removeMark(from, to, type))
    return
  }
  if (whole !== undefined) {
    v.dispatch(v.state.tr.removeMark(from, to, type).addMark(from, to, type.create({ href })))
    return
  }
  if (from === to) {
    insertLink(href, href)
    return
  }
  editor!.action(callCommand(toggleLinkCommand.key, { href }))
  if (!v.state.doc.rangeHasMark(from, to, type)) v.dispatch(v.state.tr.addMark(from, to, type.create({ href })))
}

/** Makes the list item the caret is in a to-do: a GitHub task list item, not checked. */
function markTodo() {
  const v = view()
  if (v === undefined) return
  const { $from } = v.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'list_item') {
      v.dispatch(v.state.tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: false }))
      return
    }
  }
}

/** Takes away the `/` and the filter typed for the slash menu, so the block it picks starts empty. */
function clearSlash(): void {
  const v = view()
  if (v === undefined) return
  const { $from } = v.state.selection
  if (slashQuery($from.parent.textContent) === undefined) return
  v.dispatch(v.state.tr.delete($from.start(), $from.end()))
}

/**
 * Makes the line `typedTodo` reported under `line` a link to the to-do now stored for it, found by that key and not by
 * its text, so a line the person changed while the to-do was being added still links to it (THU-549). Answers the
 * line's text and tick now, for the to-do to take them, or undefined when the line is gone or no longer a to-do line.
 */
function linkLine(line: string, todo: string): { text: string, checked: boolean } | undefined {
  const v = view()
  if (v === undefined) return undefined
  const pos = lineKey.getState(v.state)?.adding.get(line)
  const text = pos === undefined ? undefined : typedAt(v.state, pos)
  if (pos === undefined || text === undefined) {
    forgetLine(line)
    return undefined
  }
  const node = v.state.doc.nodeAt(pos)!
  quietly(v, linkWhole(v.state, pos, todo).setMeta(addedKey, line))
  return { text, checked: node.attrs.checked === true }
}

/** The lines whose to-do is on its way, with what they say now, as text and as Markdown. */
function addingLines(): [line: string, text: string, markdown: string | undefined][] {
  const v = view()
  if (v === undefined) return []
  return [...lineKey.getState(v.state)?.adding ?? []].flatMap(([line, pos]) => {
    const text = typedAt(v.state, pos)
    return text === undefined ? [] : [[line, text, todoSource(markdownAt(v.state, pos))]]
  })
}

/** The list item at `pos` as the page's Markdown has it. */
function markdownAt(state: EditorState, pos: number): string {
  const { schema } = state
  const item = state.doc.nodeAt(pos)!
  return editor!.action(ctx => ctx.get(serializerCtx)(schema.topNodeType.create(null, schema.nodes.bullet_list!.create(null, item))))
}

/**
 * Finds the lines again whose to-do was still on its way when the page was left, by their text: `linkLine` links them,
 * and the person who types on in one and leaves it adds no second to-do. A line that is known already stays.
 */
function stillAdding(lines: [line: string, text: string][]): void {
  const v = view()
  if (v === undefined || lines.every(([line]) => lineKey.getState(v.state)?.adding.has(line))) return
  v.dispatch(v.state.tr.setMeta(stillKey, lines).setMeta(syncing, true).setMeta('addToHistory', false))
}

/** Stops waiting to link the line reported under `line`: its to-do was not added. Leaving it again adds it. */
function forgetLine(line: string): void {
  const v = view()
  if (v === undefined || lineKey.getState(v.state)?.adding.has(line) !== true) return
  v.dispatch(v.state.tr.setMeta(addedKey, line).setMeta(syncing, true).setMeta('addToHistory', false))
}

/**
 * Applies a change Docs makes to keep a line with its to-do. It is not the person's: Undo leaves it, and the line is
 * not counted as typed. The page is stored all the same: the Markdown listener skips a change kept out of the history,
 * so a second step that changes nothing hands it the page as it is now, also over a change of the person it still
 * waits to report.
 */
function quietly(v: EditorView, tr: import('@milkdown/kit/prose/state').Transaction): void {
  v.dispatch(tr.setMeta(syncing, true).setMeta('addToHistory', false))
  v.dispatch(v.state.tr.setStoredMarks(v.state.storedMarks).setMeta(syncing, true))
}

/**
 * Brings to-do lines in line with their to-dos after a change in Folio Tasks: the tick and the name. What `typed` says
 * the person changed on a line, and no to-do has yet, stays: the to-do takes that when the page is stored (HYP-475).
 * Answers true when a line changed, which the page then stores.
 */
function syncTodos(typed: () => TypedOn): boolean {
  const v = view()
  if (v === undefined || !props.todosRead) return false
  const todos = new Map((props.todos ?? []).map(todo => [todo.id, todo]))
  // Asked only when a line differs, as it reads the whole page.
  let asked: TypedOn | undefined
  const isTyped = (what: keyof TypedOn, iri: string) => (asked ??= typed())[what].has(iri)
  let tr = v.state.tr
  for (const { pos, node } of taskItems(v.state.doc)) {
    const iri = linkedTodo(node)
    const todo = iri === undefined ? undefined : todos.get(iri)
    if (iri === undefined || todo === undefined) continue
    const at = tr.mapping.map(pos)
    if ((node.attrs.checked === true) !== todo.done && !isTyped('ticks', iri)) tr = tr.setNodeMarkup(at, undefined, { ...node.attrs, checked: todo.done })
    const line = firstLine(node)
    // A space at the end is one the person just typed, and no part of a name.
    const says = line.text.trim()
    const name = oneLine(todo.name)
    if (says !== '' && name !== '' && says !== name && !isTyped('names', iri)) tr = rename(tr, at + 2, node, name, iri)
  }
  if (!tr.docChanged) return false
  quietly(v, tr)
  return true
}

/** A name as a to-do line can hold it: another app may have put line ends in it. */
const oneLine = (name: string) => name.trim().split(/[\r\n]+/).map(part => part.trim()).join(' ')

/**
 * Puts a new name in the to-do line whose words start at `from`. A link to a page stays where the new name still says that
 * page's title, and only there. Around it only what differs is written, so bold, code and links to elsewhere stay. Some of
 * the words always link to the to-do: without that nothing says whose line it is.
 */
function rename(tr: import('@milkdown/kit/prose/state').Transaction, from: number, item: Node, name: string, iri: string) {
  const first = from + firstLine(item).start
  const last = first + name.length
  const renamed = withName(tr, from, item, name, iri)
  const link = renamed.doc.type.schema.marks.link!
  let named = false
  renamed.doc.nodesBetween(first, last, node => void (named ||= linkOf(node) === iri && /\S/.test(node.text!)))
  return named ? renamed : renamed.removeMark(first, last, link).addMark(first, last, link.create({ href: iri }))
}

function withName(tr: import('@milkdown/kit/prose/state').Transaction, from: number, item: Node, name: string, iri: string) {
  const line = firstLine(item)
  const first = from + line.start
  // A picture in the line has a size and no words: then the places do not match, and all of it is written.
  if (line.text.length !== line.size) return reword(tr, first, first + line.size, '', name, iri)
  const parts: { at: number, end: number, name: string }[] = []
  let at = 0
  let said = 0
  for (const link of pagesIn(item)) {
    const place = placeOf(line.text.slice(link.from, link.to), name, said)
    if (place === undefined) continue
    parts.push({ at, end: link.from, name: name.slice(said, place) })
    at = link.to
    said = place + link.to - link.from
  }
  parts.push({ at, end: line.size, name: name.slice(said) })
  // From the last one back, so the places before it hold.
  for (const part of parts.reverse()) tr = reword(tr, first + part.at, first + part.end, line.text.slice(part.at, part.end), part.name, iri)
  return tr
}

/** The links to pages in a line, by where they start and end in its words. */
function pagesIn(item: Node): { from: number, to: number }[] {
  const { start, size } = firstLine(item)
  const found: { from: number, to: number, href: string }[] = []
  item.firstChild?.forEach((child, offset) => {
    const href = linkOf(child)
    const from = offset - start
    if (href === undefined || from < 0 || from >= size || !isPage(href)) return
    const before = found.at(-1)
    // A title that is bold in part is one link.
    if (before !== undefined && before.to === from && before.href === href) before.to += child.nodeSize
    else found.push({ from, to: from + child.nodeSize, href })
  })
  return found
}

/** Where a name says these words, from a place on: as words of their own and not inside another one. */
function placeOf(words: string, name: string, from: number): number | undefined {
  for (let at = name.indexOf(words, from); at >= 0; at = name.indexOf(words, at + 1)) {
    if (!/[\p{L}\p{N}]$/u.test(name.slice(0, at)) && !/^[\p{L}\p{N}]/u.test(name.slice(at + words.length))) return at
  }
  return undefined
}

/** Writes `name` in place of `text`, as words of the to-do: only what differs is written. */
function reword(tr: import('@milkdown/kit/prose/state').Transaction, from: number, to: number, text: string, name: string, iri: string) {
  const link = tr.doc.type.schema.marks.link!.create({ href: iri })
  let start = 0
  let end = 0
  const most = Math.min(text.length, name.length)
  while (start < most && text[start] === name[start]) start++
  while (end < most - start && text.at(-1 - end) === name.at(-1 - end)) end++
  // Never between the two halves of an emoji.
  if (/[\uD800-\uDBFF]/.test(name[start - 1] ?? '')) start--
  if (end > 0 && /[\uDC00-\uDFFF]/.test(name.at(-end)!)) end--
  // The link to a page that the new name does not say goes, and the words that stay are the to-do's, with the spaces beside
  // them. A link to elsewhere stays: its address is kept nowhere but here.
  const own: [number, number][] = []
  let gone = false
  tr.doc.nodesBetween(from, to, (node, pos) => {
    const href = linkOf(node)
    const page = href !== undefined && href !== iri && isPage(href)
    if (node.isText && (href === undefined || page)) own.push([Math.max(from, pos), Math.min(to, pos + node.nodeSize)])
    gone ||= page
  })
  if (gone) for (const [at, until] of own) tr = tr.removeMark(at, until, link.type).addMark(at, until, link)
  const words = name.slice(start, name.length - end)
  if (words !== '') return tr.replaceWith(from + start, to - end, tr.doc.type.schema.text(words, [link]))
  return from + start === to - end ? tr : tr.delete(from + start, to - end)
}

/** What the lines of to-dos say, per to-do, without the marks of bold or code. */
function todoNames(): Map<string, string> {
  const names = new Map<string, string>()
  const v = view()
  for (const { node } of v === undefined ? [] : taskItems(v.state.doc)) {
    const iri = linkedTodo(node)
    if (iri !== undefined && !names.has(iri)) names.set(iri, oneLine(firstLine(node).text))
  }
  return names
}

/** Takes a to-do's lines out of the page. The to-do stays in Folio Tasks. */
function removeTodoLine(todo: string): void {
  const v = view()
  if (v === undefined) return
  let tr = v.state.tr
  for (const { pos, node } of taskItems(v.state.doc).reverse()) {
    if (linkedTodo(node) !== todo) continue
    const $pos = tr.doc.resolve(tr.mapping.map(pos))
    const list = $pos.parent
    // The last item of a list takes the list with it: a list cannot be empty.
    if (list.childCount === 1 && $pos.depth > 0) tr = tr.delete($pos.before(), $pos.after())
    else tr = tr.delete($pos.pos, $pos.pos + node.nodeSize)
  }
  if (tr.docChanged) v.dispatch(tr)
}

/** Puts the caret in the page, once the editor is made when it is still being made. */
function focus(): void {
  if (editor === undefined) unfilled.push(() => view()?.focus())
  else view()?.focus()
}

/** True while the caret is in the page. */
function hasFocus(): boolean {
  return view()?.hasFocus() === true
}

/** The page as it is now, also what was typed a moment ago and `change` has not told yet. */
function text(): string | undefined {
  return editor?.action(getMarkdown())
}

/** This Markdown the way the editor writes it, so two versions of a page can be compared. */
function normal(markdown: string): string {
  return editor === undefined ? markdown : editor.action(ctx => ctx.get(serializerCtx)(ctx.get(parserCtx)(markdown)))
}

/** Tells what was typed now, without the short wait after the last key. */
function flush(): void {
  editor?.action(ctx => ctx.get(listenerCtx).flush())
}

/**
 * Makes the page say this, and changes only what differs: the caret, the selection and the place on the screen stay
 * (THU-1434). `outside`: another app wrote it, so Undo does not take it back and `change` does not tell it.
 */
function become(markdown: string, outside: boolean): void {
  const v = view()
  if (v === undefined) return
  // What still waits to be told is the page without this change: told after it, it would take the change away again.
  if (outside) flush()
  const { state } = v
  const parsed = editor!.action(ctx => ctx.get(parserCtx)(markdown)) as Node
  // An empty line at the end, where the person is about to write, is not in the Markdown.
  const last = state.doc.lastChild
  const writing = last !== null && last.type.name === 'paragraph' && last.content.size === 0 && parsed.lastChild?.content.size !== 0
  const next = writing ? parsed.copy(parsed.content.addToEnd(last)) : parsed
  const tr = state.tr
  for (const { fromA, toA, fromB, toB } of [...computeDocDiff(state.doc, next)].reverse()) tr.replace(fromA, toA, next.slice(fromB, toB))
  if (outside) keepEnd(state.selection.$head, tr)
  if (!tr.docChanged) return
  if (!outside) {
    v.dispatch(tr)
    return
  }
  const stay = holdPlace(v)
  v.dispatch(tr.setMeta(syncing, true).setMeta('addToHistory', false))
  stay(tr.mapping)
}

/**
 * Puts back the spaces and line breaks at the end of the block with the caret. Markdown has none there, so a change
 * from elsewhere between two words would take out the space the person just typed.
 */
function keepEnd($caret: ResolvedPos, tr: Transaction): void {
  const block = $caret.parent
  if (!block.isTextblock) return
  let size = 0
  for (let i = block.childCount - 1; i >= 0; i--) {
    const node = block.child(i)
    const spaces = node.isText ? node.text!.length - node.text!.trimEnd().length : node.type.name === 'hardbreak' ? node.nodeSize : 0
    size += spaces
    if (spaces < node.nodeSize) break
  }
  if (size === 0) return
  const end = block.slice(block.content.size - size).content
  const $end = tr.doc.resolve(tr.mapping.map($caret.end(), -1))
  if ($end.parent.type !== block.type) return
  const now = $end.parent.content
  if (now.size >= size && now.cut(now.size - size).eq(end)) return
  const caret = $caret.parentOffset - (block.content.size - size)
  const at = $end.end()
  tr.insert(at, end)
  if (caret >= 0 && tr.selection.empty) tr.setSelection(TextSelection.create(tr.doc, at + caret))
}

/**
 * Notes where the block with the caret is on the screen, or without a caret the first block in view. The answer
 * scrolls the page so that block is there again after the change: what another app puts above it pushes nothing away
 * under the person's eyes. The block is found by its place in the page, as its element can hold another block then.
 */
function holdPlace(v: EditorView): (mapping: Mapping) => void {
  const boxOf = (pos: number) => {
    const dom = v.nodeDOM(pos)
    return dom instanceof HTMLElement ? dom.getBoundingClientRect() : undefined
  }
  const starts: number[] = []
  v.state.doc.forEach((_, offset) => starts.push(offset))
  const { from } = v.state.selection
  const held = v.hasFocus() ? starts.filter(pos => pos <= from).at(-1) : starts.find(pos => (boxOf(pos)?.bottom ?? 0) > 0)
  const before = held === undefined ? undefined : boxOf(held)?.top
  let box = v.dom.parentElement
  while (box !== null && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement
  const scroller = box ?? document.scrollingElement
  return (mapping) => {
    const after = held === undefined ? undefined : boxOf(mapping.map(held))?.top
    if (before === undefined || after === undefined || scroller === null || scroller.scrollTop === 0) return
    scroller.scrollTop += after - before
  }
}

/** Takes back the person's last change, as Cmd or Ctrl Z does. With `away` the focus stays where it is. */
function undo(away = false): void {
  editor?.action(callCommand(undoCommand.key))
  if (!away) view()?.focus()
}

/** The person goes elsewhere: the to-do line they typed in counts as left now, not a moment later. */
function leaveLine() {
  const v = view()
  if (v !== undefined && lineKey.getState(v.state)?.edited === true) v.dispatch(v.state.tr.setMeta(lineKey, 'blur'))
}

defineExpose({ onBlock, turnTo, addBlock, hold, keepAbove, goTo, insertBlock, setCallout, leaveLine, linkLine, forgetLine, addingLines, stillAdding, syncTodos, todoNames, removeTodoLine, undo, view, text, normal, flush, become, accept, insertMention, insertPage, typeAt, closeAt, insertImage, insertLink, format, clearSlash, focus, hasFocus, blur: () => (view()?.dom as HTMLElement | undefined)?.blur() })
</script>

<template>
  <div ref="root" class="page-editor" />
</template>
