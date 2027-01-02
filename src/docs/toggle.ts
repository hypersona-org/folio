import { $nodeSchema, $prose, $remark, $view } from '@milkdown/kit/utils'
import type { Node } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import type { Command, EditorState } from '@milkdown/kit/prose/state'
import { keymap } from '@milkdown/kit/prose/keymap'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'

/**
 * A toggle is HTML's own `<details>` with a `<summary>`, which GitHub, Obsidian and most other Markdown readers fold:
 *
 *     <details>
 *     <summary>What to bring</summary>
 *
 *     The blocks inside.
 *
 *     </details>
 *
 * Whether it is open on this screen is not written in the file: opening one is reading, not a change of the page.
 */
interface MdNode {
  type: string
  value?: string
  name?: string
  open?: boolean
  spread?: boolean | null
  children?: MdNode[]
}

const OPENING = /^<details( open)?>\s*<summary>([^<\n]*)<\/summary>\s*$/
const CLOSING = /^<\/details>\s*$/
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' }

/** The words of a summary, or undefined when it holds something a name cannot show. */
function nameIn(summary: string): string | undefined {
  const name = summary.replace(/&(?:amp|lt|gt|quot);/g, entity => ENTITIES[entity]!)
  return /&#?\w+;/.test(summary.replace(/&(?:amp|lt|gt|quot);/g, '')) ? undefined : name.trim()
}

const written = (name: string) => name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** The HTML a block is, when it is nothing else. The preset puts HTML between blocks in a paragraph of its own. */
function htmlOf(node: MdNode): string | undefined {
  if (node.type === 'html') return node.value
  return node.type === 'paragraph' && node.children?.length === 1 && node.children[0]!.type === 'html' ? node.children[0]!.value : undefined
}

/**
 * Puts what stands between `<details>` and its `</details>` in one node. HTML that does not pair up, or that says more
 * than a name in its summary, stays as it is.
 */
export function gather(node: MdNode): void {
  if (node.children === undefined) return
  const gathered: MdNode[] = []
  const waiting: { at: number, name: string, open: boolean }[] = []
  for (const child of node.children) {
    const html = htmlOf(child)
    const opening = html === undefined ? null : OPENING.exec(html)
    // An item of a list starts with a paragraph, so a toggle cannot be the first thing in it.
    const name = opening === null || (node.type === 'listItem' && gathered.length === 0) ? undefined : nameIn(opening[2]!)
    if (name !== undefined) waiting.push({ at: gathered.length, name, open: opening![1] !== undefined })
    else if (html !== undefined && /^<details/i.test(html)) waiting.push({ at: -1, name: '', open: false })
    else if (html !== undefined && CLOSING.test(html)) {
      const start = waiting.pop()
      if (start !== undefined && start.at >= 0) {
        const inside = gathered.splice(start.at).slice(1)
        gathered.push({ type: 'toggle', name: start.name, open: start.open, children: inside.length === 0 ? [{ type: 'paragraph', children: [] }] : inside })
        continue
      }
    }
    gathered.push(child)
  }
  node.children = gathered
  for (const child of gathered) gather(child)
}

/** The tags of a toggle stand apart from what is inside, also in a tight list: HTML goes on until an empty line. */
const apart = (left: MdNode, right: MdNode): number | undefined =>
  [left, right].some(each => OPENING.test(htmlOf(each) ?? '') || CLOSING.test(htmlOf(each) ?? '')) ? 1 : undefined

export const remarkToggles = $remark('remarkToggles', () => function (this: unknown) {
  const data = (this as { data: () => { toMarkdownExtensions?: unknown[] } }).data()
  ;(data.toMarkdownExtensions ??= []).push({ join: [apart] })
  return (tree: unknown) => gather(tree as MdNode)
})

/** The name of a toggle: plain words, as a `<summary>` in Markdown holds no formatting. */
export const toggleTitleSchema = $nodeSchema('toggle_title', () => ({
  content: 'text*',
  marks: '',
  defining: true,
  parseDOM: [{ tag: 'summary' }],
  toDOM: () => ['summary', 0],
  parseMarkdown: { match: () => false, runner: () => undefined },
  toMarkdown: {
    match: node => node.type.name === 'toggle_title',
    runner: (state, node) => { state.openNode('paragraph').next(node.content).closeNode() },
  },
}))

export const toggleSchema = $nodeSchema('toggle', () => ({
  content: 'toggle_title block+',
  group: 'block',
  defining: true,
  attrs: { open: { default: false } },
  parseDOM: [{ tag: 'details' }],
  toDOM: () => ['details', { open: '' }, 0],
  parseMarkdown: {
    match: node => node.type === 'toggle',
    runner: (state, node, type) => {
      const { name = '', open } = node as MdNode
      state.openNode(type, { open: open === true }).openNode(type.schema.nodes.toggle_title!)
      if (name !== '') state.addText(name)
      state.closeNode().next(node.children).closeNode()
    },
  },
  toMarkdown: {
    match: node => node.type.name === 'toggle',
    runner: (state, node) => {
      const title = node.firstChild!
      const inside = node.content.cut(title.nodeSize)
      state.addNode('html', undefined, `<details${node.attrs.open === true ? ' open' : ''}>\n<summary>${written(title.textContent)}</summary>`)
      // The line that waits for words in an empty toggle is no text of the page.
      if (!bare(node)) state.next(inside)
      state.addNode('html', undefined, '</details>')
    },
  },
}))

/** True when a toggle holds only an empty line. */
export const bare = (toggle: Node) => toggle.childCount === 2 && toggle.child(1).type.name === 'paragraph' && toggle.child(1).content.size === 0

const openKey = new PluginKey<readonly number[]>('folio-toggles')

/** The toggles that are open on this screen, by where they start. */
export const openToggles = (state: EditorState): readonly number[] => openKey.getState(state) ?? []

/** The toggle around the caret, with the place of the block in it the caret is in: 0 is its name. */
function around(state: EditorState): { pos: number, node: Node, index: number, depth: number } | undefined {
  const { $from } = state.selection
  for (let depth = $from.depth - 1; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'toggle') return { pos: $from.before(depth), node: $from.node(depth), index: $from.index(depth), depth }
  }
  return undefined
}

/** Opens the toggle that starts at `pos`, or closes it, with the caret back on its name when it was inside. */
export function flip(pos: number, open?: boolean): Command {
  return (state, dispatch) => {
    const node = state.doc.nodeAt(pos)
    if (node?.type.name !== 'toggle') return false
    const next = open ?? !shownOpen(state, () => []).has(pos)
    const tr = state.tr.setMeta(openKey, { pos, open: next }).setMeta('addToHistory', false)
    const { from } = state.selection
    const title = pos + 1 + node.firstChild!.nodeSize
    if (!next && from >= title && from < pos + node.nodeSize) tr.setSelection(TextSelection.create(state.doc, title - 1))
    dispatch?.(tr)
    return true
  }
}

/** Says for a change which toggles are open after it: for one that moves or makes blocks. */
export const keepOpen = openKey

/** Every toggle that shows what is inside: opened, or with the caret or a place that has to be seen in it. */
function shownOpen(state: EditorState, seen: (state: EditorState) => number[]): Set<number> {
  const open = new Set(openToggles(state))
  for (const at of [state.selection.from, state.selection.to, ...seen(state)]) {
    const $at = state.doc.resolve(Math.min(at, state.doc.content.size))
    for (let depth = $at.depth; depth > 0; depth--) {
      if ($at.node(depth).type.name === 'toggle' && $at.index(depth) > 0) open.add($at.before(depth))
    }
  }
  return open
}

/** Where the toggles with this name start. */
function named(doc: Node, name: string): number[] {
  const found: number[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'toggle' && node.firstChild!.textContent === name) found.push(pos)
    return !node.isTextblock
  })
  return found
}

/** Which toggles are open. `seen` names places that must show: a change an agent suggests is never hidden in one. */
export const toggles = (seen: (state: EditorState) => number[]) => $prose(() => new Plugin<readonly number[]>({
  key: openKey,
  state: {
    init: (_, state) => {
      const open: number[] = []
      state.doc.descendants((node, pos) => {
        if (node.type.name === 'toggle' && node.attrs.open === true) open.push(pos)
        return !node.isTextblock
      })
      return open
    },
    apply: (tr, value, old) => {
      const meta = tr.getMeta(openKey) as { pos: number, open: boolean } | { all: number[] } | undefined
      if (meta !== undefined && 'all' in meta) return meta.all
      const kept = !tr.docChanged ? value : value.flatMap((pos) => {
        const result = tr.mapping.mapResult(pos)
        if (!result.deleted && tr.doc.nodeAt(result.pos)?.type.name === 'toggle') return [result.pos]
        // A save from elsewhere that changes the page above it and in it writes it anew: it is the one with that name.
        const name = old.doc.nodeAt(pos)?.firstChild?.textContent
        const again = name !== undefined && named(old.doc, name).length === 1 ? named(tr.doc, name) : []
        return again.length === 1 ? again : []
      })
      if (meta === undefined) return kept
      const others = kept.filter(pos => pos !== meta.pos)
      return meta.open ? [...others, meta.pos] : others
    },
  },
  props: {
    decorations: state => DecorationSet.create(state.doc, [...shownOpen(state, seen)].flatMap((pos) => {
      const node = state.doc.nodeAt(pos)
      return node?.type.name === 'toggle' ? [Decoration.node(pos, pos + node.nodeSize, { class: 'open' }, { open: true })] : []
    })),
  },
}))

/** A toggle on the page: an arrow, its name, and under it what is inside. */
export const toggleView = $view(toggleSchema.node, () => (node, view, getPos, decorations) => {
  const dom = document.createElement('div')
  dom.className = 'toggle'
  const arrow = document.createElement('button')
  arrow.type = 'button'
  arrow.className = 'toggle-arrow'
  arrow.contentEditable = 'false'
  const contentDOM = document.createElement('div')
  contentDOM.className = 'toggle-content'
  const show = (now: readonly Decoration[]) => {
    const open = now.some(decoration => decoration.spec.open === true)
    arrow.setAttribute('aria-expanded', String(open))
    arrow.setAttribute('aria-label', open ? 'Close' : 'Open')
  }
  show(decorations)
  arrow.addEventListener('mousedown', event => event.preventDefault())
  arrow.addEventListener('click', () => {
    const pos = getPos()
    if (pos !== undefined) flip(pos, arrow.getAttribute('aria-expanded') !== 'true')(view.state, view.dispatch)
  })
  dom.append(arrow, contentDOM)
  return {
    dom,
    contentDOM,
    update: (next, now) => {
      if (next.type !== node.type) return false
      show(now)
      return true
    },
    stopEvent: event => arrow.contains(event.target as globalThis.Node),
    ignoreMutation: change => change.type !== 'selection' && !contentDOM.contains(change.target),
  }
})

/** Enter on the name goes to a new line inside an open toggle, and under a closed one. */
const enter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const toggle = around(state)
  if (!empty || toggle === undefined) return false
  const { pos, node, index, depth } = toggle
  const paragraph = state.schema.nodes.paragraph!
  if (index === 0) {
    const rest = $from.parent.textContent.slice($from.parentOffset)
    const open = openToggles(state).includes(pos)
    const tr = state.tr
    if (rest === '' && !open) {
      const end = pos + node.nodeSize
      tr.insert(end, paragraph.create())
      dispatch?.(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView())
      return true
    }
    const title = pos + 1 + node.firstChild!.nodeSize
    if (!(rest === '' && node.child(1).type === paragraph && node.child(1).content.size === 0)) {
      tr.insert(title, paragraph.create(null, rest === '' ? null : state.schema.text(rest)))
    }
    if (rest !== '') tr.delete($from.pos, $from.end())
    const inside = tr.mapping.map(title, -1) + 1
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, inside)).setMeta(openKey, { pos, open: true }).scrollIntoView())
    return true
  }
  // On an empty last line: out of the toggle.
  if ($from.depth !== depth + 1 || $from.parent.type !== paragraph || $from.parent.content.size > 0 || index !== node.childCount - 1) return false
  const end = pos + node.nodeSize
  const tr = state.tr.insert(end, paragraph.create())
  const after = index === 1 ? end + 1 : end + 1 - $from.parent.nodeSize
  if (index > 1) tr.delete($from.before(), $from.after())
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, after)).scrollIntoView())
  return true
}

/** Backspace before the name takes the toggle away and keeps its words; before the first line inside it goes to the name. */
const backspace: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const toggle = around(state)
  if (!empty || toggle === undefined || $from.parentOffset > 0 || $from.depth !== toggle.depth + 1) return false
  const { pos, node, index } = toggle
  if (index === 0) {
    const first = state.schema.nodes.paragraph!.create(null, node.firstChild!.content)
    const tr = state.tr.replaceWith(pos, pos + node.nodeSize, [first, ...(bare(node) ? [] : node.children.slice(1))])
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
    return true
  }
  if (index !== 1) return false
  const title = pos + 1 + node.firstChild!.nodeSize
  const tr = state.tr
  if ($from.parent.content.size === 0 && node.childCount > 2) tr.delete($from.before(), $from.after())
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, title - 1)).scrollIntoView())
  return true
}

/**
 * Delete at the end of the name stays there, as Backspace on the other side does: the line inside would join the name,
 * which holds no link and no picture, and in a closed toggle nobody sees what goes. It takes out an empty line.
 */
const remove: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const toggle = around(state)
  if (!empty || toggle === undefined || toggle.index !== 0 || $from.parentOffset < $from.parent.content.size) return false
  const { pos, node } = toggle
  const line = node.child(1)
  const inside = pos + 1 + node.firstChild!.nodeSize
  if (openToggles(state).includes(pos) && node.childCount > 2 && line.type.name === 'paragraph' && line.content.size === 0) dispatch?.(state.tr.delete(inside, inside + line.nodeSize))
  return true
}

/** Cmd or Ctrl and Enter opens or closes the toggle the caret is in. */
const turn: Command = (state, dispatch) => {
  const toggle = around(state)
  return toggle !== undefined && flip(toggle.pos)(state, dispatch)
}

/** Every key that joins two lines, as in ProseMirror's own keys: the last ones of a list are for a Mac only. */
export const MAC = typeof navigator !== 'undefined' && /Mac|iP(?:hone|[oa]d)/.test(navigator.platform)
const onKeys = (command: Command, keys: string[], onMac: string[]) => Object.fromEntries([...keys, ...(MAC ? onMac : [])].map(key => [key, command]))

export const toggleKeys = $prose(() => keymap({
  'Enter': enter,
  'Mod-Enter': turn,
  ...onKeys(backspace, ['Backspace', 'Mod-Backspace', 'Shift-Backspace'], ['Alt-Backspace', 'Ctrl-h']),
  ...onKeys(remove, ['Delete', 'Mod-Delete'], ['Alt-Delete', 'Ctrl-d', 'Alt-d']),
}))
