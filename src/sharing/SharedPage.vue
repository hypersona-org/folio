<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ownCover } from '@/docs/covers'
import Editor from '@/docs/Editor.vue'
import '@/docs/docs.css'
import type { SharedPage } from './withme'

// Someone else's page, drawn as Docs draws the person's own, and closed to typing. Its pictures and its cover are read
// from the sharer's storage only: a picture from anywhere else would tell that address who looks.
const props = defineProps<{ opened: SharedPage, picture: (iri: string) => Promise<string>, base: string }>()

const load = (iri: string) => props.picture(iri).catch(() => undefined)
const theirPicture = ref<string>()
const cover = computed(() => {
  const iri = props.opened.page.details.cover
  return iri === undefined ? undefined : ownCover(iri) ?? theirPicture.value
})
watch(() => props.opened.page.details.cover, async (iri) => {
  const src = iri === undefined || ownCover(iri) !== undefined ? undefined : await load(iri)
  if (iri === props.opened.page.details.cover) theirPicture.value = src
}, { immediate: true })

/** The editor takes its text when it is made: new words make a new one. */
const turn = computed(() => props.opened.markdown)
</script>

<template>
  <article class="sheet part-docs shared-page">
    <div v-if="cover" class="cover has-picture">
      <img :src="cover" alt="">
    </div>
    <div class="page-head" :class="{ 'with-cover': cover, 'with-icon': opened.page.details.icon }">
      <p v-if="opened.page.details.icon" class="shared-icon" aria-hidden="true">
        {{ opened.page.details.icon }}
      </p>
    </div>
    <h1 class="page-title">
      {{ opened.page.title }}
    </h1>
    <slot />
    <Editor :key="turn" read-only :markdown="opened.markdown" :suggestions="[]" :people="[]" :load-image="load" :base="base" />
  </article>
</template>
