<script setup lang="ts">
import { computed } from 'vue'
import Icon from './Icon.vue'
import { addedShort, daysFromToday, dueLabel } from '@/dates'
import type { Item } from '@/notebook'
import type { BoardStatus } from '@/tasks/statuses'
import { toneOf } from '@/tasks/statuses'
import { isDone } from '@/notebook'

const props = defineProps<{
  item: Item
  /** Such as "1 of 2 steps", when the to-do has steps. */
  steps?: string
  /** Who added or finished it, such as "Added by Claude". */
  by?: string
  /** The list it is in, among the to-dos of more than one list. */
  place?: { icon?: string, name: string }
  /** Its status, where that says more than that it is still to do. */
  status?: BoardStatus
  current: boolean
  disabled: boolean
}>()

defineEmits<{ open: [], done: [value: boolean], star: [value: boolean], retry: [], undo: [] }>()

const todo = computed(() => props.item.entity.data)
const done = computed(() => isDone(props.item))

/** A to-do another app or assistant just added says so, and when, in place of its usual line. */
const arrived = computed(() => props.item.fresh && props.by !== undefined)

/** Beside the name: its steps, and whether it has a note. */
const meta = computed(() => {
  if (arrived.value) return addedShort(todo.value.dateCreated)
  const parts = [
    props.steps,
    todo.value.description === undefined ? undefined : 'note',
  ].filter(part => part !== undefined).join(' · ')
  return parts.charAt(0).toUpperCase() + parts.slice(1)
})

/** Due today, or late. */
const now = computed(() => !done.value && todo.value.due !== undefined && daysFromToday(todo.value.due) <= 0)

/** Where the row stands with the server, after the usual line. Nothing when it is stored. */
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
  <div class="todo-row" :class="{ current, done, fresh: item.fresh, failed: item.mark === 'failed' }">
    <button
      type="button"
      class="tick"
      role="checkbox"
      :aria-checked="done"
      :aria-label="`Done: ${todo.name}`"
      :disabled="disabled"
      @click="$emit('done', !done)"
    >
      <Icon v-if="done" name="tick" :size="16" />
    </button>
    <button type="button" class="row-main" @click="$emit('open')">
      <span class="row-title">{{ todo.name }}</span>
      <span v-if="meta || by || mark" class="row-meta">
        <svg v-if="arrived" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5L6.95 4.4L10 5.5L6.95 6.6L6 9.5L5.05 6.6L2 5.5L5.05 4.4L6 1.5Z" fill="currentColor" /></svg>
        <template v-if="item.mark !== 'failed'">
          <span v-if="arrived" class="row-by">{{ by }} · {{ meta }}</span>
          <template v-else>
            <span v-if="meta">{{ meta }}</span>
            <template v-if="meta && by"> · </template>
            <span v-if="by" class="row-by">{{ by }}</span>
          </template>
          <template v-if="mark && (meta || by)"> · </template>
        </template>
        <span v-if="mark" class="row-mark" :class="`mark-${item.mark}`" role="status">{{ mark }}</span>
      </span>
      <span v-if="status" class="tag" :class="toneOf(status.color)">{{ status.name }}</span>
      <span v-if="place" class="from-list"><span aria-hidden="true">{{ place.icon }}</span> {{ place.name }}</span>
      <span v-if="todo.due !== undefined" class="row-when" :class="{ now }">{{ dueLabel(todo.due) }}</span>
    </button>
    <span v-if="item.mark === 'failed'" class="row-actions">
      <button type="button" class="row-button" @click="$emit('undo')">Undo</button>
      <button type="button" class="row-button primary" @click="$emit('retry')">Try again</button>
    </span>
    <button
      v-else
      type="button"
      class="star"
      :class="{ on: todo.starred }"
      :aria-pressed="todo.starred === true"
      :aria-label="`Star: ${todo.name}`"
      :disabled="disabled"
      @click="$emit('star', !todo.starred)"
    >
      <Icon name="star-row" :size="20" />
    </button>
  </div>
</template>
