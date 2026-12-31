<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { setLayout } from './arrange'
import type { Layout, LayoutKey, ThemeKey } from './templates'
import { LAYOUTS } from './templates'
import PhoneSheet from './PhoneSheet.vue'
import SlidePreview from './SlidePreview.vue'

// The layout picker of Figma v67: a popover beside the New slide card of the desktop rail (525:9687), which adds at the
// end, and a sheet on a phone (526:9916), which adds after the slide shown. Each layout is drawn by Marp in the
// deck's theme. Blank slide adds a slide with only a heading, as the card did before. Given a slide it changes that
// one's layout instead, and draws it in each (round v326, screen 5.2).
const props = defineProps<{ phone?: boolean, theme: ThemeKey, after?: number, slide?: string, current?: LayoutKey, anchor?: DOMRect }>()
const emit = defineEmits<{ pick: [layout: LayoutKey | 'blank'], close: [] }>()

const panel = ref<HTMLElement>()
const title = computed(() => props.slide !== undefined ? 'Layout of this slide' : props.after === undefined ? 'Add a slide at the end' : `Add a slide after slide ${props.after + 1}`)
const deckOf = (markdown: string) => `---\nmarp: true\ntheme: ${props.theme}\n---\n\n${markdown}\n`
const sample = (layout: Layout) => props.slide === undefined ? deckOf(layout.markdown) : setLayout(deckOf(props.slide.trim()), 0, layout.key)

/** Beside the card that opened it, kept inside the window. */
const place = computed(() => {
  const at = props.anchor
  if (at === undefined || typeof window === 'undefined') return {}
  const height = 400
  if (props.slide !== undefined) return { left: `${Math.max(12, Math.min(at.left, window.innerWidth - 612))}px`, top: `${at.bottom + 8}px` }
  const top = Math.max(12, Math.min(at.bottom - height + 20, window.innerHeight - height - 12))
  return { left: `${at.right + 16}px`, top: `${top}px` }
})

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.phone) emit('close')
}

function onOutside(event: PointerEvent) {
  if (!props.phone && panel.value !== undefined && !event.composedPath().includes(panel.value)) emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  // After the press that opened it, so that press does not close it again.
  void nextTick(() => window.addEventListener('pointerdown', onOutside))
  if (!props.phone) panel.value?.querySelector<HTMLElement>('.layout')?.focus()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('pointerdown', onOutside)
})
</script>

<template>
  <PhoneSheet v-if="phone" :label="title" @close="emit('close')">
    <h2 class="pick-title">
      {{ title }}
    </h2>
    <p class="pick-note">
      {{ slide === undefined ? 'Pick a layout, then type over its words.' : 'The words stay as they are.' }}
    </p>
    <ul class="layouts phone-grid">
      <li v-for="l in LAYOUTS" :key="l.key">
        <button type="button" class="layout" :aria-label="`${l.name}: ${l.note}`" :aria-pressed="slide === undefined ? undefined : l.key === current" @click="emit('pick', l.key)">
          <SlidePreview :markdown="sample(l)" :label="l.name" />
          <span class="layout-name">{{ l.name }}</span>
        </button>
      </li>
    </ul>
    <button v-if="slide === undefined" type="button" class="blank-link" @click="emit('pick', 'blank')">
      Blank slide
    </button>
    <Button variant="outline" size="lg" class="w-full" @click="emit('close')">
      Cancel
    </Button>
  </PhoneSheet>

  <section v-else ref="panel" class="picker" role="dialog" :aria-label="title" :style="place">
    <h2 class="pick-title">
      {{ title }}
    </h2>
    <p class="pick-note">
      {{ slide === undefined ? 'Pick a layout, then type over its words.' : 'The words stay as they are.' }}
    </p>
    <ul class="layouts">
      <li v-for="l in LAYOUTS" :key="l.key">
        <button type="button" class="layout" :aria-label="`${l.name}: ${l.note}`" :aria-pressed="slide === undefined ? undefined : l.key === current" @click="emit('pick', l.key)">
          <SlidePreview :markdown="sample(l)" :label="l.name" />
          <span class="layout-name">{{ l.name }}</span>
          <span class="layout-note">{{ l.note }}</span>
        </button>
      </li>
    </ul>
    <footer class="pick-foot">
      <template v-if="slide === undefined">
        <button type="button" class="blank" @click="emit('pick', 'blank')">
          Blank slide
        </button>
        <span aria-hidden="true">·</span>
      </template>
      <span>In the Markdown a layout is one line, such as &lt;!-- _class: columns --&gt;</span>
    </footer>
  </section>
</template>

<style scoped>
.picker {
  position: fixed;
  z-index: 30;
  width: 600px;
  max-width: calc(100vw - 24px);
  padding: 16px 18px 0;
  border: 1px solid var(--f2-line);
  border-radius: 12px;
  background: var(--f2-card);
  color: var(--f2-text);
  font-family: var(--folio-sans);
  box-shadow: var(--f2-raise);
}

.pick-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.pick-note {
  margin: 2px 0 12px;
  font-size: 12.5px;
  color: var(--f2-muted);
}

.layouts {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px 14px;
  margin: 0 0 14px;
  padding: 0;
  list-style: none;
}

.layouts.phone-grid {
  grid-template-columns: repeat(2, 1fr);
  gap: 14px;
  margin: 0;
}

.layout {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 4px;
  border: 1.5px solid transparent;
  border-radius: 8px;
  background: none;
  text-align: left;
  cursor: pointer;
}

.layout:hover,
.layout:focus-visible {
  border-color: var(--f2-agent);
  background: var(--f2-blue-bg);
  outline: none;
}

.phone-grid .layout:hover,
.phone-grid .layout:focus-visible {
  border-color: var(--f2-pink);
  background: none;
}

.layout[aria-pressed='true'] {
  border-color: var(--f2-agent);
}

.layout-name {
  margin-top: 4px;
  font-size: 13px;
  font-weight: 500;
}

.layout-note {
  font-size: 11.5px;
  color: var(--f2-muted);
}

.pick-foot {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 0 -18px;
  padding: 10px 18px;
  border-top: 1px solid var(--f2-line);
  border-radius: 0 0 12px 12px;
  background: var(--f2-side);
  font-size: 12px;
  color: var(--f2-faint);
}

.blank {
  padding: 0;
  border: 0;
  background: none;
  color: var(--f2-text);
  font: 500 13px var(--folio-sans);
  cursor: pointer;
}

.blank-link {
  align-self: flex-start;
  padding: 4px 0;
  border: 0;
  background: none;
  color: var(--f2-agent);
  font: 500 14px var(--folio-sans);
  cursor: pointer;
}
</style>
