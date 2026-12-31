<script setup lang="ts">
/** An assistant's mark: the spark on the assistants' colour, as in the frames. */
withDefaults(defineProps<{ size?: number }>(), { size: 20 })
</script>

<template>
  <span class="agent-mark" aria-hidden="true" :style="{ width: `${size}px`, height: `${size}px`, borderRadius: `${size * 0.28}px` }">
    <svg viewBox="0 0 16 16" :width="size / 2" :height="size / 2"><path d="M8 0c.5 3.9 2.1 5.5 6 6-3.9.5-5.5 2.1-6 6-.5-3.9-2.1-5.5-6-6 3.9-.5 5.5-2.1 6-6Z" fill="currentColor" transform="translate(0 2)" /></svg>
  </span>
</template>

<style scoped>
.agent-mark {
  display: inline-grid;
  flex: none;
  place-items: center;
  background: var(--f2-agent);
  color: var(--f2-on);
}
</style>
