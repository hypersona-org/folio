<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import Icon from '@/components/Icon.vue'
import type { SwitcherGroup, SwitcherItem } from './switcher'
import { marked } from './switcher'

// Find, as in round v326 ("Find anything"), with the keys of the quick switcher it grew from (v59). It opens outside the
// app, as menus do, so its colours are the root values of ui.css.

const props = defineProps<{
  open: boolean
  /** The groups to show for what is typed. Called on every keystroke, so it reads what the app already holds. */
  find: (query: string) => SwitcherGroup[]
}>()

const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const query = ref('')
const active = ref(0)
const list = ref<HTMLElement>()

const groups = computed(() => props.find(query.value.trim()).filter(group => group.items.length > 0))
/** Every row in the order shown, so the arrow keys walk across the groups. */
const rows = computed(() => groups.value.flatMap(group => group.items))
const current = computed<SwitcherItem | undefined>(() => rows.value[active.value])

watch(() => props.open, (open) => {
  if (!open) return
  query.value = ''
  active.value = 0
})
watch(query, () => { active.value = 0 })

async function move(by: number) {
  if (rows.value.length === 0) return
  active.value = (active.value + by + rows.value.length) % rows.value.length
  await nextTick()
  list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
}

function choose(item: SwitcherItem | undefined, event?: Event) {
  if (item === undefined) return
  // Ctrl or Cmd with Enter opens the thing in a new tab, when it has an address of its own.
  const apart = item.href ?? item.address
  if (event instanceof KeyboardEvent && (event.ctrlKey || event.metaKey) && apart !== undefined) {
    window.open(apart, '_blank', 'noopener')
    emit('update:open', false)
    return
  }
  // A link row is followed by the browser, so Ctrl or Cmd with a click opens it in a new tab as any link does.
  if (item.href !== undefined) {
    if (event?.type !== 'click') window.location.assign(item.href)
    emit('update:open', false)
    return
  }
  emit('update:open', false)
  item.run?.()
}

const rowId = (item: SwitcherItem) => `switcher-${item.id.replace(/[^\w-]/g, '_')}`
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="switcher-scrim" />
      <DialogContent class="switcher" aria-label="Search" @open-auto-focus.prevent="($event.currentTarget as HTMLElement | null)?.querySelector('input')?.focus()">
        <DialogTitle class="switcher-hidden">
          Search
        </DialogTitle>
        <DialogDescription class="switcher-hidden">
          Type to find something of yours, or pick something to make.
        </DialogDescription>
        <div class="switcher-field">
          <Icon name="search" />
          <input
            v-model="query"
            type="text"
            role="combobox"
            aria-label="Search or jump to"
            aria-controls="switcher-list"
            aria-expanded="true"
            aria-autocomplete="list"
            :aria-activedescendant="current === undefined ? undefined : rowId(current)"
            placeholder="Find anything of yours"
            autocomplete="off"
            spellcheck="false"
            @keydown.down.prevent="move(1)"
            @keydown.up.prevent="move(-1)"
            @keydown.enter.prevent="choose(current, $event)"
          >
          <kbd>Esc</kbd>
        </div>
        <div id="switcher-list" ref="list" class="switcher-list" role="listbox" aria-label="Results">
          <p v-if="rows.length === 0" class="switcher-none" role="status">
            Nothing here is called “{{ query.trim() }}”.
          </p>
          <div v-for="group in groups" :key="group.label" role="group" :aria-label="group.label">
            <p class="switcher-label" aria-hidden="true">
              {{ group.label }}
            </p>
            <component
              :is="item.href === undefined ? 'div' : 'a'"
              v-for="item in group.items"
              :id="rowId(item)"
              :key="item.id"
              class="switcher-row"
              role="option"
              :href="item.href"
              :aria-selected="item === current"
              :aria-label="item.hint ? `${item.title}, ${item.hint}` : item.title"
              @pointermove="active = rows.indexOf(item)"
              @click="choose(item, $event)"
            >
              <span class="switcher-sign" aria-hidden="true">
                <template v-if="item.face">{{ item.face }}</template>
                <Icon v-else :name="item.icon" />
              </span>
              <span class="switcher-title">
                <template v-for="(run, index) in marked(item.title, query)" :key="index">
                  <strong v-if="run.hit">{{ run.text }}</strong>
                  <template v-else>{{ run.text }}</template>
                </template>
              </span>
              <span v-if="item.hint" class="switcher-hint">{{ item.hint }}</span>
              <kbd v-if="item === current" aria-hidden="true">↵</kbd>
              <kbd v-else-if="item.keys" aria-hidden="true">{{ item.keys }}</kbd>
            </component>
          </div>
        </div>
        <p class="switcher-foot">
          Pages, to-dos and slides live together, so one search finds them all.
        </p>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
