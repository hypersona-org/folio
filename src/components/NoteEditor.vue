<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useDebounceFn, useEventListener } from '@vueuse/core'
import { Editor, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, remarkStringifyOptionsCtx, rootCtx } from '@milkdown/kit/core'
import {
  commonmark, imageSchema, liftListItemCommand, toggleEmphasisCommand, toggleStrongCommand, wrapInBulletListCommand,
} from '@milkdown/kit/preset/commonmark'
import { history } from '@milkdown/kit/plugin/history'
import { $prose, $view, callCommand, getMarkdown, replaceAll } from '@milkdown/kit/utils'
import { Plugin, PluginKey } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { EditorView } from '@milkdown/kit/prose/view'
import { STORE_NOW } from '@/suite/suite'

// The note of a to-do: Markdown as stored, edited as rich text. Milkdown (ProseMirror and remark) reads and writes the
// Markdown, so a note keeps everything Markdown can say: links, numbered lists, headings, code. It gives the note
// undo and redo, and Markdown typing ("- " starts a list, "**" makes bold). The editor is a chunk of its own, shared
// with Folio Docs.
const props = defineProps<{ markdown: string, disabled?: boolean }>()
const emit = defineEmits<{ change: [markdown: string], chosen: [words: boolean] }>()

type NoteFormat = 'bold' | 'italic' | 'bullets'

const root = ref<HTMLElement>()
let editor: Editor | undefined
/** True once the person changed the note and it is not handed over yet. */
let edited = false

const view = (): EditorView | undefined => editor?.ctx.get(editorViewCtx)
const current = (): string => editor === undefined ? props.markdown : editor.action(getMarkdown()).trim()

/**
 * Hands over what the person changed, once. It is asked a moment after the last key, when the person leaves the note,
 * when the panel closes and when the page goes away, so a reload while the note has the focus loses nothing.
 */
function save() {
  if (!edited) return
  edited = false
  const next = current()
  if (next !== props.markdown.trim()) emit('change', next)
}

/** A link in a note is text to edit: no click on it leaves the page or opens a tab. */
function keepLink(event: Event): boolean {
  if ((event.target as HTMLElement | null)?.closest('a') != null) event.preventDefault()
  return false
}

/** Notes what the person changed, hands it over when they leave, and keeps a link from opening inside the editor. */
const watching = $prose(() => new Plugin({
  key: new PluginKey('folio-note'),
  view: () => ({
    update(v, previous) {
      if (v.state.selection.empty !== previous.selection.empty) emit('chosen', !v.state.selection.empty)
      if (v.state.doc.eq(previous.doc) || applying) return
      edited = true
      void saveSoon()
    },
  }),
  props: {
    handleDOMEvents: {
      blur() {
        save()
        return false
      },
      click: (_, event) => keepLink(event),
      // A middle click and a click with Ctrl or Cmd would open the link in a new tab.
      auxclick: (_, event) => keepLink(event),
    },
    // "Anything worth knowing" while the note is empty.
    decorations(state) {
      const first = state.doc.firstChild
      if (state.doc.childCount !== 1 || first === null || first.type.name !== 'paragraph' || first.content.size > 0) return null
      return DecorationSet.create(state.doc, [Decoration.node(0, first.nodeSize, { 'class': 'is-empty', 'data-placeholder': 'Anything worth knowing' })])
    },
  },
}))

const saveSoon = useDebounceFn(save, 700)
useEventListener(window, 'pagehide', save)
// Folio disconnects: what was typed a moment ago is stored first.
useEventListener(window, STORE_NOW, save)

/** A picture in a note is shown as its words. A note never makes the browser ask another site for anything. */
const images = $view(imageSchema.node, () => (node) => {
  const dom = document.createElement('span')
  dom.className = 'note-image'
  dom.textContent = String(node.attrs.alt ?? '') || String(node.attrs.src ?? '')
  return { dom }
})

/** True while the editor takes in a note stored elsewhere: that is not the person's change. */
let applying = false

onMounted(async () => {
  const made = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root.value!)
      ctx.set(defaultValueCtx, props.markdown)
      ctx.update(remarkStringifyOptionsCtx, options => ({ ...options, bullet: '-' as const }))
      ctx.update(editorViewOptionsCtx, options => ({
        ...options,
        editable: () => !props.disabled,
        attributes: { 'class': 'note-body', 'role': 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note' },
      }))
    })
    .use(commonmark)
    .use(history)
    .use(watching)
    .use(images)
    .create()
  editor = made
})

onBeforeUnmount(() => {
  void editor?.destroy()
})

// The lock of a lost connection, on and off.
watch(() => props.disabled, () => view()?.setProps({ editable: () => !props.disabled }))

// A note changed by another app or an agent shows, unless the person is changing it here.
watch(() => props.markdown, (markdown) => {
  if (editor === undefined || edited || markdown.trim() === current()) return
  applying = true
  try {
    editor.action(replaceAll(markdown))
  }
  finally {
    applying = false
  }
})

/** Bold and italic on what is selected, and a bulleted list on and off, for the buttons above the note. */
function format(what: NoteFormat) {
  const v = view()
  if (editor === undefined || v === undefined || props.disabled) return
  v.focus()
  if (what === 'bold') editor.action(callCommand(toggleStrongCommand.key))
  else if (what === 'italic') editor.action(callCommand(toggleEmphasisCommand.key))
  else if (inBullets(v)) editor.action(callCommand(liftListItemCommand.key))
  else editor.action(callCommand(wrapInBulletListCommand.key))
}

function inBullets(v: EditorView): boolean {
  const { $from } = v.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'bullet_list') return true
  }
  return false
}

defineExpose({ save, format, view })
</script>

<template>
  <div ref="root" class="note-editor" />
</template>
