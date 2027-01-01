<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { polyfills } from '@marp-team/marpit-svg-polyfill'
import type { ShownMedia, TrackedMark } from './render'
import { mountSlide, styleFrame } from './render'

// One slide, drawn in a frame that may run no script: `sandbox` without `allow-scripts`. `allow-same-origin` lets this
// page build the slide inside it and lets the frame show the pictures the page fetched; with scripts off it gives the
// frame's content nothing to act with.
const props = defineProps<{
  css: string
  slide: string | undefined
  media: ReadonlyMap<string, ShownMedia>
  marks?: readonly TrackedMark[]
  label: string
}>()

const emit = defineEmits<{ drawn: [] }>()

const frame = ref<HTMLIFrameElement>()

/**
 * Safari (every browser on an iPhone) draws the HTML of a slide inside its SVG `foreignObject` at the wrong place
 * and size, so the slide showed only its background. Marp's polyfill places each slide's section by a transform
 * instead. It measures the frame, so it runs again when the frame changes size. Other browsers get no polyfill.
 */
function placeForSafari(doc: Document) {
  for (const fix of polyfills()) fix({ target: doc })
}

function draw() {
  const doc = frame.value?.contentDocument
  if (doc === null || doc === undefined || doc.body === null) return
  styleFrame(doc, props.css)
  mountSlide(doc.body, props.slide ?? '', props.media, props.marks ?? [])
  placeForSafari(doc)
  emit('drawn')
}

let resized: ResizeObserver | undefined

onMounted(() => {
  draw()
  if (typeof ResizeObserver === 'function' && polyfills().length > 0) {
    resized = new ResizeObserver(() => {
      const doc = frame.value?.contentDocument
      if (doc !== null && doc !== undefined) placeForSafari(doc)
    })
    if (frame.value !== undefined) resized.observe(frame.value)
  }
})
onBeforeUnmount(() => resized?.disconnect())
watch(() => [props.css, props.slide, props.media, props.marks], draw, { deep: false })

defineExpose({ draw, doc: () => frame.value?.contentDocument ?? undefined, box: () => frame.value?.getBoundingClientRect() })
</script>

<template>
  <iframe
    ref="frame"
    class="slide-frame"
    sandbox="allow-same-origin"
    referrerpolicy="no-referrer"
    :title="label"
    tabindex="-1"
    @load="draw"
  />
</template>

<style scoped>
.slide-frame {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
  background: transparent;
  pointer-events: none;
}
</style>
