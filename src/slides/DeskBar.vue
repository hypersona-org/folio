<script setup lang="ts">
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import Icon from '@/components/Icon.vue'
import FromPage from './FromPage.vue'
import type { PageChoice } from './FromPage.vue'
import type { LayoutKey, ThemeKey } from './templates'
import { DECK_THEMES, LAYOUTS } from './templates'
import type { MediaKind } from '@/suite/media'

// The bar over the open slide (round v326, screen 5.2): its layout, the look of the deck, slides from a page, and what
// is done with the slide as a whole. The Markdown of the deck and the pictures and files on a slide have a place here
// too; the drawing leaves them out. Where the bar is narrow its buttons lose their words, never their names, and on a
// phone it has two rows, as drawn.
defineProps<{
  phone?: boolean
  layout: LayoutKey
  theme: ThemeKey
  markdown: boolean
  pages: readonly PageChoice[]
  /** The deck has one slide, which stays. */
  only: boolean
  busy?: boolean
}>()
const emit = defineEmits<{
  layout: [at: DOMRect]
  theme: [key: ThemeKey]
  page: [id: string]
  insert: [kind: MediaKind | 'link']
  markdown: [on: boolean]
  copy: []
  remove: []
  present: []
  sheet: []
}>()

const rect = (event: MouseEvent) => (event.currentTarget as HTMLElement).getBoundingClientRect()
</script>

<template>
  <div class="desk-bar" role="toolbar" aria-label="This slide">
    <button type="button" class="desk-tool edged" aria-haspopup="dialog" :aria-label="`Layout: ${LAYOUTS.find(l => l.key === layout)?.name}`" @click="emit('layout', rect($event))">
      <Icon name="layout" :size="16" /><span class="desk-word">{{ LAYOUTS.find(l => l.key === layout)?.name }}</span><Icon name="chevron-down" :size="16" />
    </button>
    <div class="desk-themes" role="group" aria-label="Look of the slides">
      <button v-for="t in DECK_THEMES" :key="t.key" type="button" :class="`look-${t.key}`" :aria-pressed="theme === t.key" :aria-label="t.name" :title="t.name" @click="emit('theme', t.key)" />
    </div>
    <FromPage v-if="pages.length > 0" :pages="pages" @pick="emit('page', $event)" />
    <button v-if="phone" type="button" class="desk-tool square extra" aria-label="Add a picture or a file" :disabled="busy" @click="emit('sheet')">
      <Icon name="picture" :size="18" />
    </button>
    <DropdownMenu v-else>
      <DropdownMenuTrigger class="desk-tool extra" title="Add">
        <Icon name="picture" :size="16" /><span class="desk-word">Add</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" class="desk-menu">
        <DropdownMenuItem @select="emit('insert', 'image')">
          <Icon name="picture" />Picture
        </DropdownMenuItem>
        <DropdownMenuItem @select="emit('insert', 'video')">
          <Icon name="video" />Video
        </DropdownMenuItem>
        <DropdownMenuItem @select="emit('insert', 'file')">
          <Icon name="file" />File
        </DropdownMenuItem>
        <DropdownMenuItem @select="emit('insert', 'link')">
          <Icon name="link" />Link
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <button type="button" class="desk-tool extra" title="Markdown" :aria-pressed="markdown" @click="emit('markdown', !markdown)">
      <Icon name="code" :size="phone ? 18 : 16" /><span class="desk-word">Markdown</span>
    </button>
    <span class="desk-space" />
    <button type="button" class="desk-tool square" aria-label="The same slide again" title="The same slide again" @click="emit('copy')">
      <Icon name="copy" :size="18" />
    </button>
    <button type="button" class="desk-tool square" aria-label="Delete this slide" title="Delete this slide" :disabled="only" @click="emit('remove')">
      <Icon name="delete" :size="18" />
    </button>
    <button type="button" class="desk-solid" @click="emit('present')">
      <Icon name="play" :size="14" solid />Present
    </button>
  </div>
</template>
