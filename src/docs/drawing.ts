import { codeBlockSchema } from '@milkdown/kit/preset/commonmark'
import type { Node } from '@milkdown/kit/prose/model'
import { keymap } from '@milkdown/kit/prose/keymap'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state'
import type { Command, EditorState } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { EditorView, NodeView } from '@milkdown/kit/prose/view'
import { $prose, $view } from '@milkdown/kit/utils'
import { iconMarkup } from '@/components/icons'
import { NotFinished, STYLES, draw, drawn } from './mermaid'
import type { Drawing } from './mermaid'

/**
 * A block of `mermaid` code shows as a drawing, with its code behind Edit (round v342). The code stays what the page
 * holds: an assistant or another app reads and writes the same lines. The code is open while the caret is in it.
 */
export const isDrawing = (node: Node | null | undefined): boolean => node?.type.name === 'code_block' && String(node.attrs.language).toLowerCase() === 'mermaid'

/** `at` is the drawing the caret is in, once the person was in the page: a new page has its caret in the first block. */
interface Inside { met: boolean, at: number | undefined }
const inside = new PluginKey<Inside>('folio-drawing')

function around(state: EditorState): number | undefined {
  const { $from, $to } = state.selection
  return $from.sameParent($to) && isDrawing($from.parent) ? $from.before() : undefined
}

/** Keeps which drawing is open. `marked` says where an agent suggests a change: in a drawing its code then shows too. */
export const drawings = (marked: (state: EditorState) => readonly number[]) => $prose(() => new Plugin<Inside>({
  key: inside,
  state: {
    init: () => ({ met: false, at: undefined }),
    apply: (tr, was, _, state) => {
      const met = was.met || tr.selectionSet || tr.getMeta(inside) === true
      return { met, at: met ? around(state) : undefined }
    },
  },
  props: {
    handleDOMEvents: {
      focus: (view) => {
        if (inside.getState(view.state)?.met === false) view.dispatch(view.state.tr.setMeta(inside, true))
        return false
      },
    },
    decorations: (state) => {
      const open = inside.getState(state)?.at
      const found = new Map<number, string>()
      for (const pos of marked(state)) {
        const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size))
        if (isDrawing($pos.parent)) found.set($pos.before(), 'with-code')
      }
      if (open !== undefined) found.set(open, 'editing')
      return DecorationSet.create(state.doc, [...found].map(([pos, name]) => Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, { class: name })))
    },
  },
}))

/** The drawing right before (-1) or after (1) the line the caret is on, where that line starts or ends. */
function beside(state: EditorState, way: -1 | 1, outside: boolean): number | undefined {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const $edge = state.doc.resolve(way < 0 ? $from.before(depth) : $from.after(depth))
    const next = way < 0 ? $edge.nodeBefore : $edge.nodeAfter
    if (next !== null) return isDrawing(next) ? (way < 0 ? $edge.pos - next.nodeSize : $edge.pos) : undefined
    if (!outside) return undefined
  }
  return undefined
}

/** An arrow goes into the code of the drawing beside the line, as it does with every block of code. */
const into = (way: -1 | 1, key: 'up' | 'down' | 'left' | 'right'): Command => (state, dispatch, view) => {
  const { selection } = state
  if (!(selection instanceof TextSelection) || !selection.empty || view?.endOfTextblock(key) !== true) return false
  const pos = beside(state, way, true)
  if (pos === undefined) return false
  const at = way < 0 ? pos + state.doc.nodeAt(pos)!.nodeSize - 1 : pos + 1
  dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, at)).scrollIntoView())
  return true
}

/** Backspace and Delete beside a drawing choose it as a whole: the line would otherwise go into code nobody sees. */
const choose = (way: -1 | 1): Command => (state, dispatch) => {
  const { selection } = state
  if (!(selection instanceof TextSelection) || !selection.empty) return false
  const { parentOffset, parent } = selection.$from
  if (isDrawing(parent) || parentOffset !== (way < 0 ? 0 : parent.content.size)) return false
  const pos = beside(state, way, false)
  if (pos === undefined) return false
  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, pos)).scrollIntoView())
  return true
}

/** Out of the code, to the line under the drawing; where there is none the drawing itself is chosen. */
const leave: Command = (state, dispatch) => {
  const pos = around(state)
  if (pos === undefined) return false
  const end = pos + state.doc.nodeAt(pos)!.nodeSize
  const next = state.doc.nodeAt(end)
  dispatch?.(state.tr.setSelection(next?.isTextblock && !isDrawing(next) ? TextSelection.create(state.doc, end + 1) : NodeSelection.create(state.doc, pos)))
  return true
}

export const drawingKeys = $prose(() => keymap({
  ArrowUp: into(-1, 'up'),
  ArrowLeft: into(-1, 'left'),
  ArrowDown: into(1, 'down'),
  ArrowRight: into(1, 'right'),
  Backspace: choose(-1),
  Delete: choose(1),
  Escape: leave,
}))

/** What a person reads when the code is no drawing yet. */
export function saying({ line, tooMuch }: NotFinished, before: boolean): string {
  const what = tooMuch ? 'This is too much for one drawing' : line === undefined ? 'This is not finished' : `Line ${line} is not finished`
  return before ? `${what}, so this is the drawing from before it.` : `${what}.`
}

const el = <K extends keyof HTMLElementTagNameMap>(name: K, className: string, ...inside: (globalThis.Node | string)[]): HTMLElementTagNameMap[K] => {
  const made = document.createElement(name)
  made.className = className
  made.append(...inside)
  return made
}

function button(className: string, name: string, icon?: 'pencil' | 'expand' | 'close'): HTMLButtonElement {
  const made = el('button', className, ...(icon === undefined ? [] : [el('span', 'drawing-icon')]), el('span', 'drawing-word', name))
  made.type = 'button'
  made.setAttribute('aria-label', name)
  if (icon !== undefined) made.firstElementChild!.innerHTML = iconMarkup(icon)
  return made
}

/** Puts a drawing in a place of its own, where the styles of the page and of the drawing do not meet. */
function place(host: HTMLElement, drawing: Drawing): void {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
  if ('adoptedStyleSheets' in root && root.adoptedStyleSheets.length === 0) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(STYLES)
    root.adoptedStyleSheets = [sheet]
  }
  root.replaceChildren(drawing.svg)
}

/** The drawing over the whole window: as large as fits, and never smaller than it was made. */
function enlarge(drawing: Drawing): void {
  const host = el('div', 'drawing-see')
  const close = button('drawing-close', 'Close', 'close')
  const dialog = el('dialog', 'drawing-large', close, el('div', 'drawing-roll', host))
  dialog.setAttribute('aria-label', 'Drawing')
  place(host, { ...drawing, svg: drawing.svg.cloneNode(true) as SVGSVGElement })
  const scale = Math.max(1, Math.min(2.5, (window.innerWidth - 96) / drawing.width, (window.innerHeight - 128) / drawing.height))
  host.style.width = `${Math.round(drawing.width * scale)}px`
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
  dialog.addEventListener('close', () => dialog.remove())
  document.body.append(dialog)
  dialog.showModal()
}

const CODE: (node: Node) => NodeView = (node) => {
  const contentDOM = document.createElement('code')
  const dom = document.createElement('pre')
  dom.append(contentDOM)
  const name = ({ attrs }: Node) => { if (attrs.language) dom.dataset.language = String(attrs.language); else delete dom.dataset.language }
  name(node)
  return {
    dom,
    contentDOM,
    update: (next) => {
      if (next.type !== node.type || isDrawing(next)) return false
      name(next)
      return true
    },
  }
}

/** While the person types, a drawing waits for a pause; the library may take this long before the code shows instead. */
const PAUSE = 300
const PATIENCE = 3000
/** What stands beside the drawing inside its frame, on a wide page and on a phone. */
const ASIDE = 48
const PHONE = 760

function drawingOf(first: Node, view: EditorView, getPos: () => number | undefined): NodeView {
  let node = first
  const contentDOM = document.createElement('code')
  const numbers = el('div', 'drawing-numbers')
  const done = button('drawing-done', 'Done')
  const bar = el('div', 'drawing-bar', el('span', 'drawing-name', 'Drawing'), done)
  const say = el('div', 'drawing-say')
  say.setAttribute('role', 'status')
  const host = el('div', 'drawing-see')
  const edit = button('drawing-edit', 'Edit', 'pencil')
  const larger = button('drawing-larger', 'Larger', 'expand')
  const tools = el('div', 'drawing-tools', ...(view.editable ? [edit] : []), larger)
  const mark = el('div', 'drawing-mark')
  const code = el('div', 'drawing-code', mark, numbers, el('pre', '', contentDOM))
  const dom = el('div', 'drawing', bar, say, host, tools, code)
  for (const part of [bar, say, host, tools, numbers, mark]) part.contentEditable = 'false'
  numbers.setAttribute('aria-hidden', 'true')

  let shown: Drawing | undefined
  let room = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let asked = 0

  /** The width a drawing may take: of the page, or of the block it stands in. In steps, so a resize is not a new drawing for each pixel. */
  const measure = () => {
    const page = dom.closest<HTMLElement>('.page-editor')
    const outer = dom.parentElement
    if (page === null || outer === null) return 0
    const wide = outer === view.dom && page.clientWidth > PHONE
    const width = wide ? Math.max(outer.clientWidth, Math.min(1010, page.clientWidth - 128)) : outer.clientWidth
    return Math.max(240, Math.floor((width - (page.clientWidth > PHONE ? ASIDE : 12)) / 20) * 20)
  }

  const state = (now: 'waiting' | 'drawn' | 'code', wrong?: NotFinished) => {
    dom.dataset.state = now
    dom.classList.toggle('wrong', wrong !== undefined)
    say.textContent = wrong === undefined ? '' : saying(wrong, shown !== undefined)
    mark.style.top = `calc(${(wrong?.line ?? 1) - 1} * var(--line))`
    mark.hidden = wrong?.line === undefined
  }
  const show = (result: Drawing | NotFinished) => {
    clearTimeout(timer)
    if (result instanceof NotFinished) {
      state(shown === undefined ? 'code' : 'drawn', result)
      return
    }
    shown = result
    place(host, result)
    dom.style.setProperty('--w', `${Math.ceil(result.width)}px`)
    state('drawn')
  }
  const make = (pause = 0) => {
    const text = node.textContent
    const turn = ++asked
    clearTimeout(timer)
    const lines = text.split('\n').length
    if (numbers.childElementCount !== lines) numbers.replaceChildren(...Array.from({ length: lines }, (_, i) => el('span', '', String(i + 1))))
    if (text.trim() === '') {
      shown = undefined
      state('code')
      return
    }
    const before = drawn(text, room)
    if (before !== undefined) {
      show(before)
      return
    }
    if (shown === undefined && dom.dataset.state !== 'code') state('waiting')
    timer = setTimeout(() => {
      // A slow network is no reason to hide what the page says.
      timer = setTimeout(() => { if (turn === asked && shown === undefined) state('code') }, PATIENCE)
      draw(text, room).then((result) => { if (turn === asked) show(result) }, (error: unknown) => {
        if (turn !== asked) return
        if (error instanceof NotFinished) show(error)
        else {
          // The library did not arrive: the code of now, and not the drawing of before it.
          shown = undefined
          state('code')
        }
      })
    }, pause)
  }

  const again = () => { if (dom.dataset.state === 'code') make() }
  const resized = new ResizeObserver(() => {
    const now = measure()
    if (now === 0 || now === room) return
    const begins = room === 0
    room = now
    make(begins ? 0 : PAUSE)
  })
  // The node stands in the page only after this function; the observer then tells its first size.
  state('waiting')
  resized.observe(view.dom)
  window.addEventListener('online', again)

  for (const part of [bar, tools]) part.addEventListener('mousedown', event => event.preventDefault())
  edit.addEventListener('click', () => {
    const pos = getPos()
    if (pos === undefined) return
    // First the focus: without it the editor does not scroll to the caret, and on a phone the code is under the drawing.
    view.focus()
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1 + node.content.size)).scrollIntoView())
  })
  done.addEventListener('click', () => {
    leave(view.state, view.dispatch)
    view.dom.blur()
  })
  larger.addEventListener('click', () => { if (shown !== undefined) enlarge(shown) })

  return {
    dom,
    contentDOM,
    update: (next) => {
      if (!isDrawing(next)) return false
      const same = next.textContent === node.textContent
      node = next
      if (!same && room > 0) make(PAUSE)
      return true
    },
    stopEvent: event => [bar, say, tools].some(part => part.contains(event.target as globalThis.Node)),
    ignoreMutation: change => change.type !== 'selection' && !contentDOM.contains(change.target),
    destroy: () => {
      asked++
      clearTimeout(timer)
      resized.disconnect()
      window.removeEventListener('online', again)
    },
  }
}

export const drawingView = $view(codeBlockSchema.node, () => (node, view, getPos) => isDrawing(node) ? drawingOf(node, view, getPos) : CODE(node))
