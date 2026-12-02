import { $nodeSchema, $remark } from '@milkdown/kit/utils'

/**
 * A callout is a GitHub alert: a quote whose first line is `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or
 * `[!CAUTION]`. GitHub and Obsidian draw it as a callout, and any other Markdown reader shows a quote, so the file stays
 * plain. CommonMark reads the marker as text, and writing it back would escape it as `\[!NOTE]`, so the editor keeps a
 * callout as its own block and writes the marker back as it is.
 */
export const CALLOUT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const
export type CalloutKind = typeof CALLOUT_KINDS[number]

export const CALLOUT_NAMES: Record<CalloutKind, string> = {
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
}

/** One of the five kinds, or `note` for anything else. */
export function kindOf(value: string | undefined): CalloutKind {
  const kind = value?.toLowerCase()
  return (CALLOUT_KINDS as readonly string[]).includes(kind ?? '') ? kind as CalloutKind : 'note'
}

const MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*\n?/i

interface MdNode {
  type: string
  value?: string
  kind?: string
  children?: MdNode[]
}

/** The callout a quote is, read from its first line, with the marker taken out of the text; or undefined. */
export function calloutOf(quote: MdNode): MdNode | undefined {
  const first = quote.children?.[0]
  const text = first?.type === 'paragraph' ? first.children?.[0] : undefined
  if (first === undefined || text?.type !== 'text' || text.value === undefined) return undefined
  const match = MARKER.exec(text.value)
  if (match === null) return undefined
  const rest = text.value.slice(match[0].length)
  const inline = [...(first.children ?? [])]
  if (rest === '') {
    inline.shift()
    if (inline[0]?.type === 'break') inline.shift()
  }
  else inline[0] = { ...text, value: rest }
  const children = inline.length === 0 ? (quote.children ?? []).slice(1) : [{ ...first, children: inline }, ...(quote.children ?? []).slice(1)]
  return { type: 'callout', kind: match[1]!.toLowerCase(), children: children.length === 0 ? [{ type: 'paragraph', children: [] }] : children }
}

function visit(node: MdNode): void {
  const children = node.children
  if (children === undefined) return
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!
    if (child.type === 'blockquote') {
      const callout = calloutOf(child)
      if (callout !== undefined) children[i] = callout
    }
    visit(children[i]!)
  }
}

/** Reads GitHub alerts as callouts when Markdown is parsed. */
export const remarkCallouts = $remark('remarkCallouts', () => () => (tree: unknown) => visit(tree as MdNode))

export const calloutSchema = $nodeSchema('callout', () => ({
  content: 'block+',
  group: 'block',
  defining: true,
  attrs: { kind: { default: 'note' } },
  parseDOM: [{
    tag: 'aside[data-callout]',
    // Pasted HTML can carry any value here, and the kind is written back as raw Markdown: only the five kinds pass.
    getAttrs: (dom: HTMLElement) => ({ kind: kindOf(dom.dataset.callout) }),
  }],
  toDOM: node => ['aside', { 'data-callout': String(node.attrs.kind), class: `callout callout-${String(node.attrs.kind)}` }, 0],
  parseMarkdown: {
    match: node => node.type === 'callout',
    runner: (state, node, type) => {
      state.openNode(type, { kind: (node as MdNode).kind }).next(node.children).closeNode()
    },
  },
  toMarkdown: {
    match: node => node.type.name === 'callout',
    runner: (state, node) => {
      // The marker as raw text on a line of its own, so it is not escaped, then the callout's blocks.
      state.openNode('blockquote')
        .openNode('paragraph').addNode('html', undefined, `[!${kindOf(String(node.attrs.kind)).toUpperCase()}]`).closeNode()
        .next(node.content)
        .closeNode()
    },
  },
}))
