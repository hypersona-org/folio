<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import type { LinkedDeck, LinkedTodo, TaskList } from './links'
import { INBOX, dueTag } from './links'
import { backdrop } from '@/suite/scrim'

/**
 * Links a page to to-dos from Folio Tasks (a switch per to-do, grouped by list) or to one deck from Folio Slides. The
 * page only records the link; Docs never changes a to-do or a deck.
 */
const props = defineProps<{
  what: 'todos' | 'deck'
  todos: LinkedTodo[]
  lists: TaskList[]
  decks: LinkedDeck[]
  /** What the page links to now. */
  linked: Set<string>
}>()
const emit = defineEmits<{ todo: [id: string, on: boolean], deck: [id: string | undefined], close: [] }>()
const scrim = backdrop(() => emit('close'))

const query = ref('')
const input = ref<InstanceType<typeof Input>>()
const match = (text: string) => text.toLowerCase().includes(query.value.trim().toLowerCase())

const groups = computed(() => {
  const titles = new Map(props.lists.map(list => [list.container, list.title]))
  const byList = new Map<string, { title: string, todos: LinkedTodo[] }>()
  for (const todo of props.todos.filter(t => match(t.name))) {
    const title = todo.list === undefined ? INBOX : titles.get(todo.list) ?? INBOX
    const group = byList.get(title) ?? { title, todos: [] }
    group.todos.push(todo)
    byList.set(title, group)
  }
  return [...byList.values()].sort((a, b) => a.title === INBOX ? -1 : b.title === INBOX ? 1 : a.title.localeCompare(b.title))
})
const decks = computed(() => props.decks.filter(d => match(d.title)))
const title = computed(() => props.what === 'todos' ? 'Link to-dos' : 'Link a deck')
onMounted(() => (input.value?.$el as HTMLInputElement | undefined)?.focus())
</script>

<template>
  <div class="link-scrim" @pointerdown="scrim.onPointerdown" @click="scrim.onClick" @keydown.esc="emit('close')">
    <div class="link-dialog" role="dialog" aria-modal="true" aria-labelledby="link-title">
      <header>
        <h2 id="link-title">
          {{ title }}
        </h2>
        <Button variant="outline" size="xs" aria-label="Close" @click="emit('close')">
          Done
        </Button>
      </header>
      <Input ref="input" v-model="query" type="search" :aria-label="what === 'todos' ? 'Search to-dos' : 'Search decks'" :placeholder="what === 'todos' ? 'Search to-dos' : 'Search decks'" />
      <div v-if="what === 'todos'" class="link-list">
        <section v-for="group in groups" :key="group.title">
          <h3>{{ group.title }}</h3>
          <label v-for="todo in group.todos" :key="todo.id" class="link-row" :for="`link-todo-${todo.id}`">
            <span class="link-name" :class="{ done: todo.done }">{{ todo.name }}</span>
            <span v-if="todo.due && !todo.done" class="due-tag" :class="dueTag(todo.due).tone">{{ dueTag(todo.due).label }}</span>
            <Switch :id="`link-todo-${todo.id}`" :model-value="linked.has(todo.id)" :aria-label="`Link ${todo.name}`" @update:model-value="(on: boolean) => emit('todo', todo.id, on)" />
          </label>
        </section>
        <p v-if="groups.length === 0" class="picker-empty">
          {{ todos.length === 0 ? 'No to-dos in your Hypersona that Folio may read.' : 'No to-do by that name.' }}
        </p>
      </div>
      <div v-else class="link-list">
        <button v-for="deck in decks" :key="deck.id" type="button" class="link-row deck-row" :aria-pressed="linked.has(deck.id)" @click="emit('deck', linked.has(deck.id) ? undefined : deck.id)">
          <span class="deck-glyph" aria-hidden="true" />
          <span class="link-name">{{ deck.title }}</span>
          <span v-if="linked.has(deck.id)" class="linked-mark">Linked</span>
        </button>
        <p v-if="decks.length === 0" class="picker-empty">
          {{ props.decks.length === 0 ? 'No decks in your Hypersona that Folio may read.' : 'No deck by that name.' }}
        </p>
      </div>
      <p class="picker-foot">
        {{ what === 'todos' ? 'From Folio Tasks. The page links to them; Docs never changes a to-do.' : 'From Folio Slides. A page links to one deck; pick it again to unlink.' }}
      </p>
    </div>
  </div>
</template>
