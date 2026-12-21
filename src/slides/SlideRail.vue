<script setup lang="ts">
import type { Slide } from './deck'

// The rail of the approved Slides frame (v45, 384:11102): a small card per slide with its title and three lines, the
// title slide dark with its sun, and a dot on a slide that has suggestions.
// On a phone it is the strip under the slide (Figma v53, 462:8883): smaller cards in a row that scrolls sideways,
// and a card at the end that adds a slide after the one shown. The desktop rail ends with the same card, which adds a
// slide at the end of the deck, where the card sits, so a slide can be added without typing a separator in the Markdown.
// Either card opens the layout picker (Figma v67); `add` says where the card is, for the picker to sit beside it.
defineProps<{ slides: readonly Slide[], current: number, suggested: ReadonlySet<number>, strip?: boolean }>()
const emit = defineEmits<{ select: [index: number], add: [at: DOMRect] }>()

function isCover(slide: Slide): boolean {
  return /<!--\s*_class:[^>]*\bcover\b/.test(slide.text)
}
</script>

<template>
  <nav class="rail" :class="{ strip }" aria-label="Slides">
    <ol>
      <li v-for="slide in slides" :key="slide.index">
        <span class="number" :class="{ on: slide.index === current }">{{ slide.index + 1 }}</span>
        <button
          type="button"
          class="thumb"
          :class="{ on: slide.index === current, cover: isCover(slide) }"
          :aria-current="slide.index === current ? 'true' : undefined"
          :aria-label="`Slide ${slide.index + 1}: ${slide.title || 'untitled'}${suggested.has(slide.index) ? ', has suggestions' : ''}`"
          @click="emit('select', slide.index)"
        >
          <span class="title">{{ slide.title }}</span>
          <template v-if="!isCover(slide)">
            <span class="rail-bar w60" />
            <span class="rail-bar w50" />
            <span class="rail-bar w40" />
          </template>
          <span v-else class="sun" />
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
    <p v-if="suggested.size > 0" class="hint">
      Dots show slides with suggestions.
    </p>
  </nav>
</template>

<style scoped>
.rail {
  width: 188px;
  flex: none;
  height: 100%;
  overflow-y: auto;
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
  width: 8px;
  font: 500 11px/13px var(--folio-sans);
  color: #6f6d68;
}

.number.on {
  color: #37352f;
}

.thumb {
  position: relative;
  width: 132px;
  height: 74px;
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  padding: 9px;
  border: 1px solid #e9e9e7;
  border-radius: 6px;
  background: #fbf8f3;
  text-align: left;
  overflow: hidden;
}

.thumb.on {
  border: 2px solid #b23a68;
  padding: 8px;
}

.thumb:focus-visible {
  outline: 2px solid #5b4fe0;
  outline-offset: 2px;
}

.title {
  width: 100px;
  font: 800 9px/11px var(--folio-display);
  color: #37352f;
  margin-bottom: 7px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.rail-bar {
  height: 3px;
  border-radius: 2px;
  background: rgba(55, 53, 47, 0.25);
}

.w60 {
  width: 60px;
}

.w50 {
  width: 50px;
}

.w40 {
  width: 40px;
}

.thumb.cover {
  background: #1f1b2e;
  justify-content: flex-end;
}

.thumb.cover .title {
  color: #fff;
  margin: 0;
}

.sun {
  position: absolute;
  left: 93px;
  top: 9px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: #f2b84b;
}

.rail-dot {
  position: absolute;
  left: 116px;
  top: 4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5b4fe0;
}

.hint {
  margin-top: 14px;
  width: 150px;
  font: 400 11px/15px var(--folio-sans);
  color: #6f6d68;
}

.add {
  width: 47px;
  height: 47px;
  border: 1px dashed #d9d8d4;
  border-radius: 6px;
  background: none;
  color: #6f6d68;
  font: 400 18px/1 var(--folio-sans);
}

.rail:not(.strip) .add {
  width: 132px;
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
  padding: 0 16px 2px;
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

.strip .number,
.strip .rail-bar,
.strip .hint {
  display: none;
}

.strip .thumb {
  width: 84px;
  height: 47px;
  padding: 7px 8px;
}

.strip .thumb.on {
  padding: 6px 7px;
}

.strip .title {
  width: 64px;
  margin: 0;
  font-size: 7px;
  line-height: 9px;
}

.strip .sun {
  left: 65px;
  top: 5px;
  width: 12px;
  height: 12px;
}

.strip .rail-dot {
  left: 72px;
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

  .hint {
    display: none;
  }
}
</style>
