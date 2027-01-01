<script setup lang="ts">
/**
 * The parts of a page, at its right (screen 1.4 of round v326): a small line for each heading, and their names when the
 * pointer or the keyboard is there. Wide screens only, for a page with two headings or more.
 */
export interface Part {
  text: string
  level: number
  /** Where the heading starts in the page. */
  pos: number
}
defineProps<{ parts: Part[] }>()
const emit = defineEmits<{ go: [pos: number] }>()
</script>

<template>
  <nav v-if="parts.length > 1" class="page-outline" aria-label="Parts of this page">
    <button v-for="part in parts" :key="part.pos" type="button" :class="`level-${part.level}`" @click="emit('go', part.pos)">
      <span>{{ part.text }}</span><i aria-hidden="true" />
    </button>
  </nav>
</template>
