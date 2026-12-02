<script setup lang="ts">
// The Folio icon, three tiles (v44 icon sheet 376:68, as drawn in v45 384:10970): Tasks, Docs and Slides.
withDefaults(defineProps<{ size?: number }>(), { size: 30 })
</script>

<template>
  <svg class="folio-mark" :width="size" :height="size" viewBox="0 0 30 30" aria-hidden="true">
    <rect x="0.15" y="0.15" width="29.7" height="29.7" rx="7.2" fill="#fff" stroke="#e9e9e7" stroke-width="0.3" />
    <rect x="5.1" y="5.1" width="9" height="9" rx="2.4" fill="#6b4bc2" />
    <rect x="15.3" y="5.1" width="9" height="9" rx="2.4" fill="#1e7666" />
    <rect x="5.1" y="15.3" width="19.2" height="9" rx="2.4" fill="#b23a68" />
  </svg>
</template>
