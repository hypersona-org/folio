<script setup lang="ts">
import type { Slide } from './deck'
import type { ShownMedia } from './render'
import SlideThumb from './SlideThumb.vue'

// The rail of the Slides view: every slide small, as it is drawn, and a dot on a slide that has suggestions.
// On a phone it is the strip under the slide (Figma v53, 462:8883): smaller cards in a row that scrolls sideways,
// and a card at the end that adds a slide after the one shown. The desktop rail ends with the same card, which adds a
// slide at the end of the deck, where the card sits, so a slide can be added without typing a separator in the Markdown.
// Either card opens the layout picker (Figma v67); `add` says where the card is, for the picker to sit beside it.
defineProps<{
  slides: readonly Slide[]
  current: number
  suggested: ReadonlySet<number>
  strip?: boolean
  /** The deck as Marp draws it, one drawing per slide, and the media it shows. */
  css: string
  drawn: readonly string[]
  media: ReadonlyMap<string, ShownMedia>
}>()
const emit = defineEmits<{ select: [index: number], add: [at: DOMRect] }>()
</script>

<template>
  <nav class="rail" :class="{ strip }" aria-label="Slides">
    <ol>
      <li v-for="slide in slides" :key="slide.index">
        <span class="number" :class="{ on: slide.index === current }">{{ slide.index + 1 }}</span>
        <button
          type="button"
          class="thumb"
          :class="{ on: slide.index === current }"
          :aria-current="slide.index === current ? 'true' : undefined"
          :aria-label="`Slide ${slide.index + 1}: ${slide.title || 'untitled'}${suggested.has(slide.index) ? ', has suggestions' : ''}`"
          @click="emit('select', slide.index)"
        >
          <SlideThumb :css="css" :slide="drawn[slide.index]" :media="media" :title="slide.title" />
          <span v-if="suggested.has(slide.index)" class="rail-dot" />
        </button>
      </li>
      <li class="add-slide">
        <span v-if="!strip" class="number" />
        <button type="button" class="add" :aria-label="strip ? 'New slide after this one' : 'New slide at the end'" @click="emit('add', ($event.currentTarget as HTMLElement).getBoundingClientRect())">
          +<span v-if="!strip" class="add-name">New slide</span>
        </button>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.rail {
  width: 216px;
  flex: none;
  height: 100%;
  overflow: hidden auto;
  padding: 20px 16px;
  background: #fafaf9;
  border-right: 1px solid #e9e9e7;
}

ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

li {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}

.number {
  width: 16px;
  flex: none;
  text-align: right;
  font: 500 11px/13px var(--folio-sans);
  color: #6f6d68;
}

.number.on {
  color: #37352f;
}

.thumb {
  position: relative;
  width: 160px;
  flex: none;
  padding: 0;
  border: 1px solid #e9e9e7;
  border-radius: 6px;
  background: #fbf8f3;
  text-align: left;
  overflow: hidden;
}

.thumb.on {
  border-color: #b23a68;
  box-shadow: 0 0 0 1px #b23a68;
}

.thumb:focus-visible {
  outline: 2px solid #5b4fe0;
  outline-offset: 2px;
}

.rail-dot {
  position: absolute;
  right: 7px;
  top: 6px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5b4fe0;
  box-shadow: 0 0 0 2px #fff;
}

.add {
  width: 60px;
  height: 60px;
  border: 1px dashed #d9d8d4;
  border-radius: 6px;
  background: none;
  color: #6f6d68;
  font: 400 18px/1 var(--folio-sans);
}

.rail:not(.strip) .add {
  width: 160px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 15px;
}

.add-name {
  font: 500 12px/1 var(--folio-sans);
}

.add:hover {
  border-color: #b9b7b1;
  color: #37352f;
}

.add:focus-visible {
  outline: 2px solid #5b4fe0;
  outline-offset: 2px;
}

/* The phone strip of the approved v53 frame. */
.rail.strip {
  width: auto;
  height: auto;
  margin: 0 -16px;
  padding: 2px 16px;
  overflow-x: auto;
  overflow-y: hidden;
  border: 0;
  background: none;
  scrollbar-width: none;
}

.strip ol {
  flex-direction: row;
  gap: 8px;
}

.strip .number {
  display: none;
}

.strip .thumb {
  width: 104px;
}

.strip .rail-dot {
  right: 6px;
  top: 5px;
  width: 7px;
  height: 7px;
}

@media (max-width: 899px) {
  .rail:not(.strip) {
    width: 100%;
    height: auto;
    padding: 12px 16px;
    overflow-x: auto;
    overflow-y: hidden;
    border-right: 0;
    border-bottom: 1px solid #e9e9e7;
  }

  ol {
    flex-direction: row;
  }
}
</style>
