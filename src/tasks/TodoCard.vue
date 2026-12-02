<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDraggable } from '@dnd-kit/vue'
import { Badge } from '@/components/ui/badge'
import checkWhite from '@/suite/icons/check-white.svg'
import { daysFromToday, dueLabel } from '@/dates'
import type { Item } from '@/notebook'
import { isDone } from '@/notebook'
import { sortedTags } from './tags'

// One card of the Tasks board (v43 372:305 and 372:394): the name, its tags and who it belongs to.
const props = defineProps<{
  item: Item
  /** Such as "1 of 2 steps", when the to-do has steps. */
  steps?: string
  current: boolean
  disabled: boolean
  /** The card can be picked up and dropped on another column. */
  movable?: boolean
  /** The persona's initial, for the avatar. */
  initial: string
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
/** Due within two days, or late: orange. Later: blue (the two date tags of the frame). */
const soon = computed(() => todo.value.due !== undefined && daysFromToday(todo.value.due) <= 2)
const mark = computed(() => {
  switch (props.item.mark) {
    case 'not-saved': return 'Not saved yet'
    case 'failed': return 'Couldn’t save'
    case 'conflict': return 'Changed elsewhere'
    default: return undefined
  }
})
</script>

<template>
  <article ref="card" role="article" class="todo-card" :class="{ current, done, fresh: item.fresh, dragging: isDragging, movable }" :aria-label="todo.name">
    <div class="card-head">
      <button
        v-if="done"
        type="button"
        class="card-check"
        role="checkbox"
        aria-checked="true"
        :aria-label="`Done: ${todo.name}`"
        :disabled="disabled"
        @click="$emit('done', false)"
      >
        <img :src="checkWhite" alt="" width="11" height="11">
      </button>
      <button type="button" class="card-title" @click="$emit('open')">
        {{ todo.name }}
      </button>
    </div>
    <div class="card-tags">
      <Badge v-if="todo.due !== undefined" variant="secondary" class="tag h-auto rounded-sm px-1.5 py-px text-xs/4 font-normal" :class="soon && !done ? 'orange' : 'blue'">
        {{ dueLabel(todo.due) }}
      </Badge>
      <Badge v-for="each in sortedTags(todo.tags)" :key="each" variant="secondary" class="tag green h-auto rounded-sm px-1.5 py-px text-xs/4 font-normal">
        {{ each }}
      </Badge>
      <Badge v-if="steps" variant="secondary" class="tag grey h-auto rounded-sm px-1.5 py-px text-xs/4 font-normal">
        {{ steps }}
      </Badge>
      <Badge v-if="todo.starred" variant="secondary" class="tag yellow h-auto rounded-sm px-1.5 py-px text-xs/4 font-normal">
        Starred
      </Badge>
      <span v-if="item.fresh" class="card-by">Added by another app</span>
      <span v-if="mark" class="card-mark" :class="`mark-${item.mark}`" role="status">{{ mark }}</span>
      <span class="card-space" />
      <span class="card-avatar" aria-hidden="true">{{ initial }}</span>
    </div>
  </article>
</template>
