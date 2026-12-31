<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState, Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

// The deck's Markdown, as stored: the "Markdown" side of the Slides view. The editor lives in a shadow root. CodeMirror
// (style-mod) uses constructable style sheets (adoptedStyleSheets) only there: in the document it adds a <style>
// element, which the container's content security policy (`style-src 'self'`) refuses. Unstyled, the line-number
// gutter spread over the whole editor, hid the text and took every tap.
const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string], 'cursor': [position: number], 'focus': [focused: boolean] }>()

// Quiet Markdown colours in the Folio palette: headings bold, not underlined; syntax marks greyed.
const folioHighlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '700', color: 'var(--f2-text)' },
  { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: 'var(--f2-faint)' },
  { tag: tags.comment, color: 'var(--f2-muted)', fontStyle: 'italic' },
  { tag: [tags.link, tags.url], color: 'var(--f2-agent)' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.monospace, color: 'var(--f2-pink)' },
])

/**
 * What the scoped styles gave the editor before it moved into the shadow root, where they do not reach. Inherited
 * properties (the font size) still come in from `.editor`. The editor fills its host, and the host takes the height
 * the Slides view leaves it: the text scrolls inside it to its last line. Before, the editor was up to 560 px tall in a
 * host the view shrank to fit the window, so the end of a long deck was cut off and could not be scrolled to.
 */
const folioTheme = EditorView.theme({
  '&': { flex: '1 1 auto', minHeight: '0' },
  '.cm-scroller': { fontFamily: 'var(--folio-mono, ui-monospace, monospace)', lineHeight: '1.55' },
  '.cm-content': { caretColor: 'var(--f2-text)' },
  '.cm-cursor': { borderLeftColor: 'var(--f2-text)' },
  '.cm-gutters': { background: 'var(--f2-side)', color: 'var(--f2-faint)', borderRight: '1px solid var(--f2-line)' },
  '.cm-activeLine, .cm-activeLineGutter': { background: 'color-mix(in srgb, var(--f2-agent) 9%, transparent)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--f2-agent-bg)' },
})

const host = ref<HTMLElement>()
let view: EditorView | undefined

onMounted(() => {
  const root = host.value!.shadowRoot ?? host.value!.attachShadow({ mode: 'open' })
  const parent = document.createElement('div')
  // Set through the style object, which the content security policy allows; a style attribute in markup it refuses.
  Object.assign(parent.style, { flex: '1 1 auto', minHeight: '0', display: 'flex', flexDirection: 'column' })
  root.replaceChildren(parent)
  view = new EditorView({
    root,
    parent,
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        // Bold and italic as in a page and a note (the shortcuts list, v60); before the basic keys, which give Mod-i another job.
        Prec.high(keymap.of([
          { key: 'Mod-b', run: () => { wrap('**', '**'); return true } },
          { key: 'Mod-i', run: () => { wrap('*', '*'); return true } },
        ])),
        basicSetup,
        markdown(),
        syntaxHighlighting(folioHighlight),
        folioTheme,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Deck Markdown' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) emit('update:modelValue', update.state.doc.toString())
          if (update.selectionSet || update.docChanged) emit('cursor', update.state.selection.main.head)
          if (update.focusChanged) emit('focus', update.view.hasFocus)
        }),
      ],
    }),
  })
})

watch(() => props.modelValue, (value) => {
  if (view === undefined || value === view.state.doc.toString()) return
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
})

/** Puts `text` at the cursor, for the insert buttons. */
function insert(text: string) {
  if (view === undefined) return
  const at = view.state.selection.main.head
  view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length } })
  view.focus()
}

/** Puts `before` and `after` around the selection, or around nothing at the cursor, for the phone's Bold key. */
function wrap(before: string, after: string) {
  if (view === undefined) return
  const { from, to } = view.state.selection.main
  view.dispatch({
    changes: [{ from, insert: before }, { from: to, insert: after }],
    selection: from === to ? { anchor: from + before.length } : { anchor: from + before.length, head: to + before.length },
  })
  view.focus()
}

/** Puts a new line holding `text` after the cursor's line, for the phone's New slide and Notes keys. */
function insertLine(text: string, cursorAt = text.length) {
  if (view === undefined) return
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const insert = `\n${text}`
  view.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + 1 + cursorAt } })
  view.focus()
}

/** Ends typing: the phone keyboard closes. */
function blur() {
  view?.contentDOM.blur()
}

defineExpose({ insert, wrap, insertLine, blur })

onBeforeUnmount(() => view?.destroy())
</script>

<template>
  <div ref="host" class="editor" />
</template>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  width: 100%;
  min-height: 320px;
  border: 1px solid var(--f2-line);
  border-radius: 10px;
  background: var(--f2-card);
  overflow: hidden;
  font-size: 13px;
}

@media (max-width: 899px) {
  /* Safari on iPhone zooms into editable text smaller than 16 px. The editor grows with the deck, so the page
     scrolls once instead of a scroll area inside another. */
  .editor {
    flex: none;
    font-size: 16px;
  }
}
</style>
