<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/Icon.vue'
import { daysFromToday, dueLabel } from '@/dates'
import type { SharedTodos } from './withme'

// Someone else's list, to look at: what is still to do, the soonest first, and what is done. Nothing ticks.
const props = defineProps<{ opened: SharedTodos }>()

const open = computed(() => props.opened.todos.filter(todo => !todo.done).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')))
const done = computed(() => props.opened.todos.filter(todo => todo.done))
const groups = computed(() => [{ name: 'To do', todos: open.value }, { name: 'Done', todos: done.value }].filter(group => group.todos.length > 0))
const now = (due: string) => daysFromToday(due) <= 0
</script>

<template>
  <article class="shared-list">
    <h1>{{ opened.title }}</h1>
    <p class="shared-count">
      {{ opened.todos.length === 0 ? 'Nothing on this list yet.' : `${open.length} to do, ${done.length} done` }}
    </p>
    <slot />
    <section v-for="group in groups" :key="group.name" :aria-label="group.name">
      <h2>{{ group.name }} <span>{{ group.todos.length }}</span></h2>
      <ul>
        <li v-for="todo in group.todos" :key="todo.id" :class="{ done: todo.done }">
          <span class="shared-tick" role="img" :aria-label="todo.done ? 'Done' : 'To do'"><Icon v-if="todo.done" name="tick" :size="15" /></span>
          <span class="shared-name">{{ todo.name }}</span>
          <span v-if="todo.due && !todo.done" class="shared-when" :class="{ now: now(todo.due) }">{{ dueLabel(todo.due) }}</span>
        </li>
      </ul>
    </section>
  </article>
</template>
