<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import Icon from '@/components/Icon.vue'
import { parseDeck } from '@/slides/deck'
import PresentMode from '@/slides/PresentMode.vue'
import type { ShownMedia } from '@/slides/render'
import { renderDeck } from '@/slides/render'
import SlideFrame from '@/slides/SlideFrame.vue'
import SlideThumb from '@/slides/SlideThumb.vue'
import { linkedPictures } from './pictures'
import type { SharedDeck } from './withme'

// Someone else's deck: one slide large, all of them under it, and Present. Their notes are not shown.
const props = defineProps<{ opened: SharedDeck, picture: (iri: string) => Promise<string>, base: string }>()

const phone = useMediaQuery('(max-width: 899px)')
const slides = computed(() => parseDeck(props.opened.markdown).slides)
const drawn = computed(() => renderDeck(props.opened.markdown))
const current = ref(0)
watch(() => slides.value.length, (count) => { current.value = Math.min(current.value, Math.max(0, count - 1)) })
const label = (at: number) => `Slide ${at + 1}: ${slides.value[at]?.title || 'untitled'}`

const media = shallowRef(new Map<string, ShownMedia>())
watch(() => props.opened.markdown, (markdown) => {
  for (const { iri, kind } of linkedPictures(markdown)) {
    if (media.value.has(iri)) continue
    props.picture(iri).then((url) => { media.value = new Map(media.value).set(iri, { kind, name: '', url }) }, () => undefined)
  }
}, { immediate: true })

const presenting = ref(false)
const go = (by: number) => { current.value = Math.min(slides.value.length - 1, Math.max(0, current.value + by)) }
useEventListener(window, 'keydown', (event) => {
  if (presenting.value || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('[role="dialog"]') !== null) return
  if ((event.target as Element | null)?.closest?.('input, textarea, [contenteditable="true"]')) return
  if (event.key === 'ArrowRight') go(1)
  else if (event.key === 'ArrowLeft') go(-1)
})
</script>

<template>
  <article class="shared-deck">
    <header>
      <h1>{{ opened.title }}</h1>
      <button type="button" class="shared-present" @click="presenting = true">
        <Icon name="play" :size="15" solid />Present
      </button>
    </header>
    <slot />
    <div class="shared-slide">
      <SlideFrame :css="drawn.css" :slide="drawn.slides[current]" :media="media" :label="label(current)" />
    </div>
    <ol aria-label="Slides">
      <li v-for="(slide, at) in slides" :key="at">
        <button type="button" :class="{ on: at === current }" :aria-label="label(at)" :aria-current="at === current ? 'true' : undefined" @click="current = at">
          <SlideThumb :css="drawn.css" :slide="drawn.slides[at]" :media="media" :title="slide.title" />
        </button>
      </li>
    </ol>
    <PresentMode v-if="presenting" plain :css="drawn.css" :drawn="drawn.slides" :slides="slides" :title="opened.title" :media="media" :start="current" :phone="phone" @close="presenting = false; current = $event" />
  </article>
</template>
