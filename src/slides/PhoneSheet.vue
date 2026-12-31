<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { backdrop } from '@/suite/scrim'

// A sheet that rises from the bottom of a phone screen over a dimmed page (Figma v53: insert 463:8882, suggestions
// 463:9011). A tap on the dimmed page or Escape closes it.
defineProps<{ label: string }>()
const emit = defineEmits<{ close: [] }>()
const scrim = backdrop(() => emit('close'))
const sheet = ref<HTMLElement>()

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  sheet.value?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="sheet-scrim" @pointerdown="scrim.onPointerdown" @click="scrim.onClick">
    <section ref="sheet" class="sheet" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1">
      <span class="grabber" aria-hidden="true" />
      <slot />
    </section>
  </div>
</template>

<style scoped>
.sheet-scrim {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: flex-end;
  background: var(--f2-veil);
}

.sheet {
  width: 100%;
  max-height: 85dvh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px 16px calc(16px + env(safe-area-inset-bottom));
  border-radius: 18px 18px 0 0;
  background: var(--f2-card);
  color: var(--f2-text);
  font-family: var(--folio-sans);
  outline: none;
}

.grabber {
  align-self: center;
  width: 36px;
  height: 5px;
  border-radius: 3px;
  background: var(--f2-line-strong);
}
</style>
