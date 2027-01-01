<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { useIntersectionObserver } from '@vueuse/core'
import type { ShownMedia } from './render'
import SlideFrame from './SlideFrame.vue'

/**
 * One slide of the rail, small, as Marp draws it. Each is a frame of its own, so a long deck draws only the slides near
 * the part of the rail that shows, and keeps them once drawn. Until then the slide's title stands in.
 */
defineProps<{ css: string, slide: string | undefined, media: ReadonlyMap<string, ShownMedia>, title: string }>()

const box = ref<HTMLElement>()
/** The rail scrolls, so what is near is measured from the rail and not from the window. */
const rail = shallowRef<HTMLElement | null>()
const near = ref(false)

const { stop, isSupported } = useIntersectionObserver(box, (entries) => {
  if (!entries.some(entry => entry.isIntersecting)) return
  near.value = true
  stop()
}, { root: rail, rootMargin: '300px' })

onMounted(() => {
  rail.value = box.value?.closest<HTMLElement>('.rail') ?? null
  if (!isSupported.value) near.value = true
})
</script>

<template>
  <span ref="box" class="slide-thumb" aria-hidden="true">
    <SlideFrame v-if="near" :css="css" :slide="slide" :media="media" :label="title" />
    <span v-else class="slide-thumb-title">{{ title }}</span>
  </span>
</template>

<style scoped>
.slide-thumb {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  pointer-events: none;
}

.slide-thumb-title {
  display: block;
  padding: 8px;
  overflow: hidden;
  color: var(--f2-muted);
  font: 600 10px/13px var(--folio-sans);
}
</style>
