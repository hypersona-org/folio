<script setup lang="ts">
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

// The keyboard shortcuts of Folio (round v60, frame 498:9238): the list the quick switcher's row and the ? key open.
// It names only keys that work. It opens outside the app, as the switcher does, with the switcher's own parts.

defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const GROUPS: readonly { label: string, keys: readonly (readonly [what: string, key: string])[] }[] = [
  {
    label: 'Anywhere in Folio',
    keys: [['Search or jump to', 'Ctrl K'], ['New to-do, in Tasks', 'N'], ['Close a to-do, a menu or this list', 'Esc'], ['Show this list', '?']],
  },
  { label: 'In search', keys: [['Move up and down', '↑ ↓'], ['Open', '↵'], ['Open in a new tab', 'Ctrl ↵']] },
  { label: 'While you write', keys: [['Bold', 'Ctrl B'], ['Italic', 'Ctrl I'], ['Link, in a page', 'Ctrl K']] },
]
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="switcher-scrim" />
      <DialogContent class="switcher shortcuts">
        <div class="switcher-field">
          <DialogTitle class="shortcuts-title">
            Keyboard shortcuts
          </DialogTitle>
          <kbd aria-hidden="true">Esc</kbd>
        </div>
        <DialogDescription class="switcher-hidden">
          The keys that work in Folio Tasks, Docs and Slides. Bold and italic work in a note, a page and a deck's Markdown.
        </DialogDescription>
        <div class="switcher-list">
          <section v-for="group in GROUPS" :key="group.label" :aria-label="group.label">
            <p class="switcher-label" aria-hidden="true">
              {{ group.label }}
            </p>
            <dl>
              <div v-for="[what, key] in group.keys" :key="what" class="switcher-row shortcuts-row">
                <dt class="switcher-title">
                  {{ what }}
                </dt>
                <dd><kbd>{{ key }}</kbd></dd>
              </div>
            </dl>
          </section>
        </div>
        <p class="switcher-foot shortcuts-foot">
          On a Mac, Ctrl is ⌘. Keys for a letter work when you are not typing.
        </p>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
