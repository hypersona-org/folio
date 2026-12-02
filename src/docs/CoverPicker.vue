<script setup lang="ts">
import { COVERS, coverIri, ownCover } from './covers'
import { Button } from '@/components/ui/button'
import BarIcon from './BarIcon.vue'

/**
 * Picks a page's cover (round v126): one of Folio's covers, or one of the person's pictures through the add-media
 * dialog. A panel under the cover on a wide screen, a bottom sheet on a phone.
 */
defineProps<{ phone?: boolean, hasCover: boolean }>()
const emit = defineEmits<{ pick: [iri: string], pictures: [], remove: [], close: [] }>()
</script>

<template>
  <div v-if="phone" class="sheet-scrim" @click="emit('close')" />
  <div class="cover-picker" :class="{ 'phone-sheet': phone }" role="dialog" aria-label="Cover">
    <div class="picker-head">
      <p class="picker-title">
        Cover
      </p>
      <Button v-if="hasCover" type="button" variant="ghost" size="sm" class="remove-cover text-(--f-muted)" @click="emit('remove')">
        Remove
      </Button>
    </div>
    <p class="format-label">
      Folio covers
    </p>
    <div class="cover-grid">
      <button v-for="cover in COVERS" :key="cover.id" type="button" class="cover-choice" :aria-label="cover.name" @click="emit('pick', coverIri(cover.id))">
        <img :src="ownCover(coverIri(cover.id))" alt="">
        <span>{{ cover.name }}</span>
      </button>
    </div>
    <p class="format-label">
      From your Hypersona
    </p>
    <Button type="button" variant="outline" class="your-pictures w-full justify-start" @click="emit('pictures')">
      <BarIcon name="image" :size="16" />Choose one of your pictures…
    </Button>
    <p class="picker-note">
      The page keeps a link to the picture; nothing is copied.
    </p>
  </div>
</template>
