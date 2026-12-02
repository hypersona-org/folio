<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { backdrop } from '@/suite/scrim'

// The Delete deck dialog of Figma v67 (525:10470). Only the deck's Markdown file goes; the pictures and files it links
// to are files of their own, so the dialog names them and says they stay.
defineProps<{ title: string, files: readonly string[] }>()
const emit = defineEmits<{ confirm: [], close: [] }>()
const scrim = backdrop(() => emit('close'))
const cancel = ref<InstanceType<typeof Button>>()

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  // Cancel has the focus, so Enter right after opening keeps the deck.
  ;(cancel.value?.$el as HTMLElement | undefined)?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="delete-scrim" @pointerdown="scrim.onPointerdown" @click="scrim.onClick">
    <section class="delete-panel" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-what">
      <h2 id="delete-title" class="delete-title">
        Delete “{{ title }}”?
      </h2>
      <p id="delete-what" class="delete-what">
        The deck’s Markdown file is deleted from your Hypersona, for every app that can read decks. Pictures and files it
        links to stay where they are.
      </p>
      <p v-if="files.length > 0" class="delete-files">
        {{ files.length }} {{ files.length === 1 ? 'file' : 'files' }} linked from this deck stay: {{ files.join(', ') }}
      </p>
      <footer class="delete-foot">
        <Button ref="cancel" variant="outline" @click="emit('close')">
          Cancel
        </Button>
        <Button class="delete-go" @click="emit('confirm')">
          Delete deck
        </Button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.delete-scrim {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(55, 53, 47, 0.35);
}

.delete-panel {
  width: min(440px, 100%);
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 22px 24px 18px;
  border-radius: 14px;
  background: #fff;
  color: #37352f;
  font-family: var(--folio-sans);
  box-shadow: 0 24px 64px rgba(15, 15, 15, 0.2);
}

.delete-title {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.delete-what {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.45;
  color: #6f6e69;
}

.delete-files {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: #f7f6f3;
  font-size: 12.5px;
  color: #787774;
  overflow-wrap: anywhere;
}

.delete-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}

.delete-go {
  background: #d9483b;
  color: #fff;
}

.delete-go:hover {
  background: #c23d31;
}
</style>
