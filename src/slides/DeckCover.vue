<script setup lang="ts">
import { onBeforeUnmount, shallowRef, watch } from 'vue'
import { dataUrl } from '@/suite/bytes'
import type { MediaStore } from '@/suite/media'
import { parseDeck } from './deck'
import type { ShownMedia } from './render'
import { renderDeck } from './render'
import SlideThumb from './SlideThumb.vue'

// The first slide of a deck, as it is drawn, with its pictures.
const props = defineProps<{ markdown: string, title: string, store: MediaStore, base: string }>()

const drawn = shallowRef<{ css: string, slide?: string }>({ css: '' })
const media = shallowRef(new Map<string, ShownMedia>())
let gone = false

watch(() => {
  const deck = parseDeck(props.markdown)
  // The front matter holds the theme; the other slides need not be drawn.
  return `${deck.frontMatter}\n${deck.slides[0]?.text ?? ''}`
}, (first) => {
  const { css, slides } = renderDeck(first)
  drawn.value = { css, slide: slides[0] }
  const wanted = parseDeck(first).slides[0]?.media ?? []
  for (const iri of wanted.filter(each => each.startsWith(`${props.base}/`) && !media.value.has(each))) {
    void props.store.bytes(iri).then(dataUrl).then((url) => {
      if (!gone) media.value = new Map(media.value).set(iri, { kind: 'image', name: '', url })
    }).catch(() => undefined)
  }
}, { immediate: true })
onBeforeUnmount(() => { gone = true })
</script>

<template>
  <SlideThumb :css="drawn.css" :slide="drawn.slide" :media="media" :title="title" />
</template>
