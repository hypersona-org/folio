<script setup lang="ts">
import Icon from '@/components/Icon.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SlashItem } from './format'
import { slashMatches } from './format'

/**
 * The menu that opens on `/` at the start of an empty line (screen 1.4 of round v326): the blocks to write with, then what can come
 * from the person's Hypersona. Typing after the `/` filters it; the arrow keys and Enter pick from it.
 */
const props = defineProps<{
  at: DOMRect
  query: string
  /** A key the editor passed on while the menu is open. Bumped with a counter, so the same key twice counts twice. */
  pressed?: { key: 'ArrowUp' | 'ArrowDown' | 'Enter' | 'Escape', n: number }
}>()
const emit = defineEmits<{ pick: [item: SlashItem], close: [] }>()

const found = computed(() => slashMatches(props.query))
const groups = computed(() => ([['write', 'Write'], ['hypersona', 'From your Hypersona']] as const)
  .map(([id, name]) => ({ id, name, items: found.value.filter(i => i.group === id) })).filter(group => group.items.length > 0))
const current = ref(0)
watch(() => props.query, () => (current.value = 0))
/** The arrow keys go past the edge of a menu that scrolls: the current one stays in view. */
const reveal = () => void nextTick(() => menu.value?.querySelector('[aria-selected=true]')?.scrollIntoView?.({ block: 'nearest' }))
watch(() => props.pressed, (pressed) => {
  if (pressed === undefined) return
  const count = found.value.length
  if (pressed.key === 'Escape') emit('close')
  else if (pressed.key === 'Enter') {
    const item = found.value[current.value]
    if (item) emit('pick', item)
    else emit('close')
  }
  else if (count > 0) current.value = (current.value + (pressed.key === 'ArrowDown' ? 1 : count - 1)) % count
  reveal()
})

/**
 * Under the line when there is room, as in the frame; above it otherwise. The room is the visible part of the page:
 * on a phone it ends at the keyboard (the formatting row gives way to the menu) and starts under the phone bar. When
 * the whole menu fits on neither side it takes the larger one and scrolls, so it never covers the line or runs under
 * the keyboard. Only the visual viewport tells where the keyboard starts (iOS Safari keeps `window.innerHeight`).
 */
const menu = ref<HTMLElement>()
const height = ref(0)
/** The side of the line the menu opened on. Typing makes it shorter, and it stays there instead of jumping over the line. */
const side = ref<'over' | 'under'>()
const viewport = ref({ top: 0, bottom: typeof window === 'undefined' ? 960 : window.innerHeight, width: typeof window === 'undefined' ? 1440 : window.innerWidth })
function measure() {
  const vv = typeof window === 'undefined' ? undefined : window.visualViewport
  if (vv != null) viewport.value = { top: vv.offsetTop, bottom: vv.offsetTop + vv.height, width: vv.width }
  else if (typeof window !== 'undefined') viewport.value = { top: 0, bottom: window.innerHeight, width: window.innerWidth }
  // The style sheet caps the menu at 364 px.
  if (menu.value !== undefined) height.value = Math.min(menu.value.scrollHeight, 364)
  if (height.value > 0) side.value ??= height.value <= viewport.value.bottom - 8 - (props.at.bottom + 8) ? 'under' : 'over'
}
/** The keyboard came or went: the room is another one. */
function resized() {
  side.value = undefined
  measure()
}
onMounted(() => {
  measure()
  window.visualViewport?.addEventListener('resize', resized)
  window.visualViewport?.addEventListener('scroll', measure)
})
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', resized)
  window.visualViewport?.removeEventListener('scroll', measure)
})
watch(() => [props.query, props.at], () => void nextTick(measure))

const place = computed(() => {
  const { top: shown, bottom: end, width } = viewport.value
  const first = shown + 56
  const last = end - 8
  const wanted = height.value
  const over = props.at.top - 8 - first
  const under = last - (props.at.bottom + 8)
  const left = `${Math.max(8, Math.min(props.at.left - 2, width - 320 - 8))}px`
  if (wanted <= over && side.value === 'over') return { left, top: `${props.at.top - 8 - wanted}px` }
  if (wanted <= under || under >= over) return { left, top: `${props.at.bottom + 8}px`, maxHeight: `${Math.max(120, under)}px` }
  return { left, top: `${first}px`, maxHeight: `${over}px` }
})
const indexOf = (item: SlashItem) => found.value.indexOf(item)
/** An entry's own class. Prefixed: the suite's style sheets share one page, and Tasks styles a bare `.todos`. */
const kind = (item: SlashItem) => `slash-${item.id}`
</script>

<template>
  <div ref="menu" class="slash-menu" role="listbox" aria-label="Insert" :style="place" @mousedown.prevent>
    <template v-for="group in groups" :key="group.id">
      <p class="format-label">
        {{ group.name }}
      </p>
      <button
        v-for="item in group.items"
        :key="item.id"
        type="button"
        role="option"
        class="slash-item"
        :class="[{ current: indexOf(item) === current }, kind(item)]"
        :aria-selected="indexOf(item) === current"
        @mouseenter="current = indexOf(item)"
        @click="emit('pick', item)"
      >
        <Icon class="slash-glyph" :name="item.glyph" :size="18" />
        <span class="slash-text"><span class="slash-name">{{ item.name }}</span><span class="slash-hint">{{ item.hint }}</span></span>
      </button>
    </template>
    <p v-if="found.length === 0" class="picker-empty">
      Nothing by that name. Esc closes this.
    </p>
  </div>
</template>
