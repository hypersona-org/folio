<script setup lang="ts">
// The Folio mark of the approved signed-out frames (round v51, 457:8658): three cards, one for each part.
withDefaults(defineProps<{ size?: number }>(), { size: 30 })
</script>

<template>
  <svg class="folio-mark" :width="size" :height="size" viewBox="0 0 30 30" overflow="visible" aria-hidden="true">
    <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#b23a68" transform="translate(8.29 18.7) rotate(14)" />
    <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#1e7666" transform="translate(13.56 15.62) rotate(4)" />
    <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#6b4bc2" transform="translate(20.14 12.39) rotate(-8)" />
  </svg>
</template>
