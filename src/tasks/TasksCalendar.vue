<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/Icon.vue'
import { Button } from '@/components/ui/button'
import type { Item } from '@/notebook'
import { isDone } from '@/notebook'
import type { CalendarDay } from './arrange'
import { calendarMonth } from './arrange'

// The Calendar view of the board (tab of frame 372:125): the month in Monday-first weeks, each to-do on its due day.
// Dragging a to-do onto another day moves its due date there. To-dos without a date are listed under the month.
const props = defineProps<{
  items: Item[]
  current?: string
  disabled: boolean
  now?: Date
}>()

const emit = defineEmits<{ open: [item: Item], due: [item: Item, day: string] }>()

const today = computed(() => props.now ?? new Date())
const month = ref(new Date(today.value.getFullYear(), today.value.getMonth(), 1))
const weeks = computed(() => calendarMonth(props.items, month.value, today.value))
const undated = computed(() => props.items.filter(item => item.entity.data.due === undefined && !isDone(item)))
const monthName = computed(() => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(month.value))
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** A day shows this many to-dos; the rest are counted. */
const SHOWN = 3

const dragged = ref<string>()
const over = ref<string>()

function step(by: number) {
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + by, 1)
}

function thisMonth() {
  month.value = new Date(today.value.getFullYear(), today.value.getMonth(), 1)
}

function drop(day: CalendarDay) {
  const item = props.items.find(each => each.key === dragged.value)
  dragged.value = undefined
  over.value = undefined
  if (item !== undefined && !props.disabled) emit('due', item, day.key)
}

function label(day: CalendarDay): string {
  const date = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(day.date)
  return day.items.length === 0 ? date : `${date}, ${day.items.length} ${day.items.length === 1 ? 'to-do' : 'to-dos'}`
}
</script>

<template>
  <section class="calendar" aria-label="Calendar">
    <header class="calendar-head">
      <h2 class="calendar-month">
        {{ monthName }}
      </h2>
      <span class="views-space" />
      <Button variant="ghost" size="sm" class="calendar-today" @click="thisMonth">
        Today
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Previous month" @click="step(-1)">
        <Icon name="back" :size="16" />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Next month" @click="step(1)">
        <Icon name="chevron-right" :size="18" />
      </Button>
    </header>
    <div class="calendar-grid" role="grid" :aria-label="monthName">
      <div class="calendar-row calendar-weekdays" role="row">
        <span v-for="name in WEEKDAYS" :key="name" class="calendar-weekday" role="columnheader">{{ name }}</span>
      </div>
      <div v-for="week in weeks" :key="week[0]!.key" class="calendar-row" role="row">
        <div
          v-for="day in week"
          :key="day.key"
          class="calendar-day"
          :class="{ outside: !day.inMonth, today: day.today, over: over === day.key }"
          role="gridcell"
          :aria-label="label(day)"
          @dragover.prevent="over = day.key"
          @dragleave="over = over === day.key ? undefined : over"
          @drop.prevent="drop(day)"
        >
          <span class="calendar-date">{{ day.date.getDate() }}</span>
          <button
            v-for="item in day.items.slice(0, SHOWN)"
            :key="item.key"
            type="button"
            class="calendar-todo"
            :class="{ done: isDone(item), current: item.key === current }"
            :draggable="!disabled"
            @click="emit('open', item)"
            @dragstart="dragged = item.key"
            @dragend="dragged = undefined; over = undefined"
          >
            {{ item.entity.data.name }}
          </button>
          <span v-if="day.items.length > SHOWN" class="calendar-more">{{ day.items.length - SHOWN }} more</span>
        </div>
      </div>
    </div>
    <div v-if="undated.length" class="calendar-undated">
      <h3>No date</h3>
      <p class="calendar-hint">
        Drag a to-do onto a day to give it that date.
      </p>
      <div class="calendar-undated-list">
        <button
          v-for="item in undated"
          :key="item.key"
          type="button"
          class="calendar-todo"
          :class="{ current: item.key === current }"
          :draggable="!disabled"
          @click="emit('open', item)"
          @dragstart="dragged = item.key"
          @dragend="dragged = undefined; over = undefined"
        >
          {{ item.entity.data.name }}
        </button>
      </div>
    </div>
  </section>
</template>
