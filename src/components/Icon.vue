<script setup lang="ts">
import { ICONS } from './icons'
import type { IconName } from './icons'

/** An icon, in the current text colour. Every icon has the same grid and line; `solid` fills it. */
withDefaults(defineProps<{ name: IconName, size?: number, solid?: boolean }>(), { size: 16 })
</script>

<template>
  <svg class="icon" :width="size" :height="size" viewBox="0 0 24 24" :fill="solid ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-for="d in ICONS[name]" :key="d" :d="d" />
  </svg>
</template>
