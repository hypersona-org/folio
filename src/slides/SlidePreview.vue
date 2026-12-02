<script lang="ts">
import type { Rendered } from './render'
import { renderDeck } from './render'

/** Decks drawn so far, shared by every preview: a gallery draws the same small decks again as the person picks. */
const drawn = new Map<string, Rendered>()

function render(markdown: string): Rendered {
  let found = drawn.get(markdown)
  if (found === undefined) {
    found = renderDeck(markdown)
    if (drawn.size > 64) drawn.clear()
    drawn.set(markdown, found)
  }
  return found
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import SlideFrame from './SlideFrame.vue'

// A small slide drawn by Marp in the deck's theme, for the galleries of the New deck dialog and the layout picker
// (Figma v67). It is the slide the deck will hold, not a drawing of it, so the gallery cannot drift from the theme.
const props = defineProps<{ markdown: string, index?: number, label: string }>()

const NO_MEDIA = new Map()

const rendered = computed(() => render(props.markdown))
</script>

<template>
  <span class="slide-preview" aria-hidden="true">
    <SlideFrame :css="rendered.css" :slide="rendered.slides[index ?? 0]" :media="NO_MEDIA" :label="label" />
  </span>
</template>

<style scoped>
.slide-preview {
  display: block;
  overflow: hidden;
  border-radius: 4px;
  box-shadow: 0 0 0 1px rgba(55, 53, 47, 0.09);
}
</style>
