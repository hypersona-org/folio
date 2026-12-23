<script setup lang="ts">
import { computed } from 'vue'
import TodoRow from '@/components/TodoRow.vue'
import type { Item } from '@/notebook'
import { thisWeek } from './arrange'

// The This week view of the board (tab of frame 372:125): late to-dos, then today and the six days after it, then
// to-dos without a date. Empty days stay, so the week reads as a week.
const props = defineProps<{
  items: Item[]
  current?: string
  disabled: boolean
  steps: (item: Item) => string | undefined
  /** Who added or finished a to-do, such as "Added by Claude". */
  by: (item: Item) => string | undefined
  now?: Date
}>()

defineEmits<{ open: [item: Item], done: [item: Item, value: boolean], star: [item: Item, value: boolean], retry: [item: Item], undo: [item: Item] }>()

/** The days stay when they are empty; "No date" shows only with a to-do in it. */
const groups = computed(() => thisWeek(props.items, props.now).filter(group => group.key !== 'none' || group.items.length > 0))
</script>

<template>
  <div class="week" aria-label="This week">
    <section v-for="group in groups" :key="group.key" class="week-day" :class="{ late: group.key === 'late', 'is-empty': group.items.length === 0 }" :aria-label="group.name">
      <h2 class="week-name">
        {{ group.name }} <span class="week-count">{{ group.items.length || '' }}</span>
      </h2>
      <ul v-if="group.items.length" class="rows">
        <li v-for="item in group.items" :key="item.key">
          <TodoRow
            :item="item"
            :steps="steps(item)"
            :by="by(item)"
            :current="item.key === current"
            :disabled="disabled"
            @open="$emit('open', item)"
            @done="$emit('done', item, $event)"
            @star="$emit('star', item, $event)"
            @retry="$emit('retry', item)"
            @undo="$emit('undo', item)"
          />
        </li>
      </ul>
      <p v-else class="week-nothing">
        Nothing due
      </p>
    </section>
  </div>
</template>
