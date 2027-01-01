<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDraggable } from '@dnd-kit/vue'
import Icon from '@/components/Icon.vue'
import checkWhite from '@/suite/icons/check-white.svg'
import { daysFromToday, dueLabel } from '@/dates'
import type { Item } from '@/notebook'
import { isDone } from '@/notebook'
import { sortedTags } from './tags'

// One card of the board (round v326, screen 4.1): a tick, the name, when it is due, where it is, and what else it holds.
const props = defineProps<{
  item: Item
  /** Such as "1 of 2 steps", when the to-do has steps. */
  steps?: string
  /** Who added or finished it, such as "Added by Claude". */
  by?: string
  /** The list it is in, on a board with the to-dos of more than one list. */
  place?: { icon?: string, name: string }
  current: boolean
  disabled: boolean
  /** The card can be picked up and dropped on another column. */
  movable?: boolean
}>()

defineEmits<{ open: [], done: [value: boolean] }>()

const todo = computed(() => props.item.entity.data)
// The card is dragged to another column with the mouse, a finger (press and hold) or the keyboard (focus the card,
// Space or Enter to pick it up, the arrow keys to move it, Space or Enter to drop, Escape to put it back).
// A card that stays where it is (a phone, a lost connection) is not handed to the library, which would otherwise mark
// it as disabled for assistive technology together with the buttons in it.
const card = ref<HTMLElement>()
const held = computed(() => props.movable === true ? card.value : undefined)
const { isDragging } = useDraggable({ id: () => props.item.key, disabled: () => props.movable !== true, element: held })
const done = computed(() => isDone(props.item))
/** Due today, or late. */
const now = computed(() => todo.value.due !== undefined && daysFromToday(todo.value.due) <= 0)
const mark = computed(() => {
  switch (props.item.mark) {
    case 'not-saved': return 'Not saved yet'
    case 'failed': return 'Couldn’t save'
    case 'conflict': return 'Changed elsewhere'
    default: return undefined
  }
})
const detailed = computed(() => (todo.value.due !== undefined && !done.value) || props.place !== undefined || props.steps !== undefined || (todo.value.tags?.length ?? 0) > 0
  || props.by !== undefined || mark.value !== undefined)
</script>

<template>
  <article ref="card" role="article" class="todo-card" :class="{ current, done, fresh: item.fresh, dragging: isDragging, movable }" :aria-label="todo.name">
    <div class="card-head">
      <button
        type="button"
        class="card-check"
        role="checkbox"
        :aria-checked="done"
        :aria-label="`Done: ${todo.name}`"
        :disabled="disabled"
        @click="$emit('done', !done)"
      >
        <span class="card-tick"><img v-if="done" :src="checkWhite" alt="" width="11" height="11"></span>
      </button>
      <button type="button" class="card-title" @click="$emit('open')">
        {{ todo.name }}
      </button>
      <span v-if="todo.starred" class="card-star" role="img" aria-label="Starred"><Icon name="star" :size="15" /></span>
    </div>
    <div v-if="detailed" class="card-details">
      <span v-if="todo.due !== undefined && !done" class="due-chip" :class="{ now }"><Icon name="calendar" :size="13" />{{ dueLabel(todo.due) }}</span>
      <span v-if="place" class="from-list"><span aria-hidden="true">{{ place.icon }}</span> {{ place.name }}</span>
      <span v-if="steps">{{ steps }}</span>
      <span v-for="each in sortedTags(todo.tags)" :key="each" class="card-tag">#{{ each }}</span>
      <span v-if="by" class="card-by">{{ by }}</span>
      <output v-if="mark" class="card-mark" :class="`mark-${item.mark}`">{{ mark }}</output>
    </div>
  </article>
</template>
