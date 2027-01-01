<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import type { Slide } from './deck'
import type { ShownMedia } from './render'
import SlideThumb from './SlideThumb.vue'
import Icon from '@/components/Icon.vue'

// The slides of the deck, small, as they are drawn (round v326, screen 5.2), with a dot on a slide that has suggestions.
// On a phone it is the strip under the slide. The last card adds a slide after the open one and says where it is, for the
// layout picker to stand beside it. A slide is dragged to another place, or moved with Alt and an arrow key; Delete
// deletes it.
const props = defineProps<{
  slides: readonly Slide[]
  current: number
  suggested: ReadonlySet<number>
  strip?: boolean
  /** The deck as Marp draws it, one drawing per slide, and the media it shows. */
  css: string
  drawn: readonly string[]
  media: ReadonlyMap<string, ShownMedia>
}>()
const emit = defineEmits<{ select: [index: number], add: [at: DOMRect], move: [from: number, to: number], remove: [index: number] }>()

const list = ref<HTMLElement>()
const held = ref<number>()
const over = ref<number>()

function drop(to: number) {
  const from = held.value
  held.value = undefined
  over.value = undefined
  if (from !== undefined && from !== to) emit('move', from, to)
}

/** Keeps the open slide in sight in the rail, and moves nothing else of the page. */
watch(() => props.current, async () => {
  await nextTick()
  const rail = list.value?.parentElement
  const at = list.value?.querySelector('[aria-current]')?.getBoundingClientRect()
  if (!rail || at === undefined) return
  const box = rail.getBoundingClientRect()
  const by = (from: number, to: number, first: number, end: number) => from < first ? from - first - 16 : to > end ? to - end + 16 : 0
  rail.scrollTop += by(at.top, at.bottom, box.top, box.bottom)
  rail.scrollLeft += by(at.left, at.right, box.left, box.right)
})

async function key(event: KeyboardEvent, at: number) {
  if (event.metaKey || event.ctrlKey) return
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    emit('remove', at)
  }
  else {
    const to = at + (/^Arrow(?:Down|Right)$/.test(event.key) ? 1 : /^Arrow(?:Up|Left)$/.test(event.key) ? -1 : 0)
    if (to === at) return
    // The page itself listens to the arrows too, for when nothing has the focus.
    event.preventDefault()
    event.stopPropagation()
    if (props.slides[to] === undefined) return
    if (event.altKey) emit('move', at, to)
    else emit('select', to)
  }
  await nextTick()
  list.value?.querySelector<HTMLElement>('[aria-current]')?.focus()
}
</script>

<template>
  <nav class="rail" :class="{ strip }" aria-label="Slides">
    <ol ref="list">
      <li v-for="slide in slides" :key="slide.index" :class="{ over: over === slide.index && held !== slide.index }" @dragover.prevent="over = slide.index" @drop.prevent="drop(slide.index)">
        <span class="number" :class="{ on: slide.index === current }">{{ slide.index + 1 }}</span>
        <button
          type="button"
          class="thumb"
          :class="{ on: slide.index === current }"
          :draggable="!strip"
          :aria-current="slide.index === current ? 'true' : undefined"
          :aria-label="`Slide ${slide.index + 1}: ${slide.title || 'untitled'}${suggested.has(slide.index) ? ', has suggestions' : ''}`"
          aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Delete"
          @click="emit('select', slide.index)"
          @keydown="key($event, slide.index)"
          @dragstart="held = slide.index"
          @dragend="held = undefined; over = undefined"
        >
          <SlideThumb :css="css" :slide="drawn[slide.index]" :media="media" :title="slide.title" />
          <span v-if="suggested.has(slide.index)" class="rail-dot" />
        </button>
      </li>
      <li class="add-slide">
        <button type="button" class="add" @click="emit('add', ($event.currentTarget as HTMLElement).getBoundingClientRect())">
          <Icon name="plus" :size="16" />New slide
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
  padding: 16px 16px 40px 10px;
  background: var(--f2-side);
}

ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

li {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr);
  gap: 4px;
}

.number {
  color: var(--f2-faint);
  font: 400 13px/18px var(--f2-ui);
  text-align: center;
}

.number.on {
  color: var(--f2-agent);
  font-weight: 700;
}

.thumb {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 7px;
  background: var(--f2-bg);
  box-shadow: 0 0 0 1px rgb(15 15 15 / 10%);
}

.thumb.on {
  box-shadow: 0 0 0 3px var(--f2-agent);
}

.thumb:focus-visible {
  outline: 2px solid var(--f2-agent);
  outline-offset: 4px;
}

.over .thumb {
  outline: 3px dashed var(--f2-agent);
  outline-offset: 3px;
}

.rail-dot {
  position: absolute;
  right: 7px;
  top: 6px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--f2-agent);
  box-shadow: 0 0 0 2px #fff;
}

.add {
  display: inline-flex;
  grid-column: 1 / -1;
  align-items: center;
  justify-self: start;
  gap: 7px;
  height: 34px;
  margin-left: 18px;
  padding: 0 11px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--f2-muted);
  font: 500 14px/20px var(--f2-ui);
  white-space: nowrap;
}

.add:hover {
  background: var(--f2-hover);
  color: var(--f2-text);
}

/* The strip under the slide on a phone. */
.rail.strip {
  width: auto;
  height: auto;
  margin: 0 -16px;
  padding: 12px 16px 16px;
  overflow: auto hidden;
  scrollbar-width: none;
}

.strip ol {
  flex-direction: row;
  align-items: center;
  gap: 14px;
}

.strip li {
  display: block;
  flex: none;
}

.strip .number {
  display: none;
}

.strip .thumb {
  width: 122px;
}

.strip .add {
  height: 44px;
  margin: 0;
}
</style>
