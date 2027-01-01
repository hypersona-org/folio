<script setup lang="ts">
import type { MediaStore } from '@/suite/media'
import Icon from '@/components/Icon.vue'
import type { DeckSummary } from './decks'
import DeckCover from './DeckCover.vue'
import FromPage from './FromPage.vue'
import type { PageChoice } from './FromPage.vue'
import { parseDeck } from './deck'

// Slides as a place of its own (round v326, screen 5.1): every deck as a small pile with its first slide on top.
defineProps<{
  decks: readonly DeckSummary[]
  markdown: (key: string) => string
  store: MediaStore
  base: string
  pages: readonly PageChoice[]
}>()
const emit = defineEmits<{ open: [key: string], present: [key: string], blank: [], starter: [], page: [id: string] }>()

const count = (markdown: string) => {
  const n = parseDeck(markdown).slides.length
  return `${n} ${n === 1 ? 'slide' : 'slides'}`
}
</script>

<template>
  <section class="shelf">
    <h1>Slides</h1>
    <p class="shelf-line">
      Start with a blank slide, or let a page become one.
    </p>
    <div class="shelf-start">
      <button type="button" class="desk-solid" @click="emit('blank')">
        <Icon name="plus" :size="16" />New slides
      </button>
      <FromPage v-if="pages.length > 0" :pages="pages" edged @pick="emit('page', $event)" />
      <button type="button" class="desk-tool" @click="emit('starter')">
        <Icon name="layout" :size="16" />From an example
      </button>
    </div>
    <ul v-if="decks.length > 0" class="shelf-decks" aria-label="Decks">
      <li v-for="deck in decks" :key="deck.key">
        <button type="button" class="pile" :aria-label="`Open ${deck.title}`" @click="emit('open', deck.key)">
          <i /><i />
          <span class="pile-top"><DeckCover :markdown="markdown(deck.key)" :title="deck.title" :store="store" :base="base" /></span>
        </button>
        <div class="pile-foot">
          <p>
            <b>{{ deck.title }}</b>
            <small>{{ count(markdown(deck.key)) }}</small>
          </p>
          <button type="button" class="desk-tool square" :aria-label="`Present ${deck.title}`" title="Present" @click="emit('present', deck.key)">
            <Icon name="play" :size="16" />
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.shelf {
  flex: 1;
  padding: 26px max(28px, calc(50% - 600px)) 90px;
  overflow: hidden auto;
}

.shelf h1 {
  margin: 0;
  color: var(--f2-text);
  font: 750 44px/1.08 var(--f2-display-font);
  letter-spacing: -0.036em;
}

.shelf-line {
  margin: 8px 0 0;
  color: var(--f2-muted);
  font: 400 16.5px/24px var(--f2-ui);
}

.shelf-start {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 24px 0 36px;
}

.shelf-start :deep(.desk-solid),
.shelf-start :deep(.desk-tool) {
  height: 42px;
  padding: 0 16px;
  border-radius: 12px;
}

.shelf-decks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 44px 38px;
  margin: 0;
  padding: 0 14px 0 0;
  list-style: none;
}

.pile {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: none;
}

.pile > i,
.pile-top {
  border-radius: 14px;
  background: var(--f2-bg);
  transition: transform 0.25s cubic-bezier(0.2, 0.9, 0.3, 1);
}

.pile > i {
  position: absolute;
  inset: 0;
  box-shadow: 0 0 0 1px rgb(15 15 15 / 8%), 0 1px 2px rgb(15 15 15 / 4%);
}

.pile > i:first-child {
  transform: rotate(3.4deg) translate(6px, 2px);
}

.pile > i:nth-child(2) {
  transform: rotate(1.7deg) translate(3px, 1px);
}

.pile:hover > i:first-child {
  transform: rotate(6deg) translate(14px, 0);
}

.pile:hover > i:nth-child(2) {
  transform: rotate(3deg) translate(7px, 0);
}

.pile-top {
  position: relative;
  display: block;
  overflow: hidden;
  box-shadow: 0 0 0 1px rgb(15 15 15 / 5%), 0 1px 2px rgb(15 15 15 / 4%), 0 14px 38px rgb(15 15 15 / 11%);
}

.pile-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 16px;
}

.pile-foot p {
  display: grid;
  flex: 1;
  min-width: 0;
  margin: 0;
}

.pile-foot b {
  overflow: hidden;
  color: var(--f2-text);
  font: 600 16px/22px var(--f2-ui);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pile-foot small {
  color: var(--f2-faint);
  font: 400 13.5px/20px var(--f2-ui);
}

@media (max-width: 899px) {
  .shelf {
    padding: 30px 20px 40px;
  }

  .shelf h1 {
    font-size: 35px;
  }

  .shelf-decks {
    grid-template-columns: minmax(0, 1fr);
    gap: 34px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pile > i {
    transition: none;
  }
}
</style>
