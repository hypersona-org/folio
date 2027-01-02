<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import Icon from '@/components/Icon.vue'
import TypingBar from '@/components/TypingBar.vue'
import { dueLabel } from '@/dates'
import type { List } from '@/notebook'
import { dueOn, quickDays } from './arrange'
import { lookOf } from './look'

/**
 * The bar above the keyboard of a phone while a new to-do is typed (round v336, screen 7): the day it is for and the list
 * it goes to, in one tap. The lists take the place of the keyboard, as the panels of a page do.
 */
const props = defineProps<{
  /** The field the name is typed in. The bar is there while it has the focus. */
  field: HTMLInputElement | undefined
  /** The day it is for, as `YYYY-MM-DD`. */
  day: string | undefined
  /** The person's lists, to pick one from. Without them the list is settled, as in a column of a list's own board. */
  lists?: List[]
  /** The list it goes to, or undefined for the Inbox. */
  list?: string | undefined
}>()
const emit = defineEmits<{ day: [day: string], list: [container: string | undefined] }>()

const phone = useMediaQuery('(max-width: 899px)')
const bar = ref<InstanceType<typeof TypingBar>>()
const typing = ref(false)
const picking = ref(false)
const days = computed(() => quickDays().slice(0, 2))
const other = computed(() => props.day !== undefined && !days.value.some(each => each.key === props.day) ? props.day : undefined)
const chosen = computed(() => props.lists?.find(each => each.container === props.list))
const places = computed(() => [{ container: undefined, title: 'Inbox' }, ...props.lists ?? []])

const inBar = (element: Element | null) => element?.closest('.typing-bar') != null
function focusMoved(event: FocusEvent) {
  const to = event.target as Element
  typing.value = to === props.field || (typing.value && inBar(to))
  if (!inBar(to)) picking.value = false
}
function focusLost() {
  setTimeout(() => {
    // Another app or tab is in front: the person comes back to the bar as it was.
    if (!document.hasFocus() || document.activeElement === props.field || inBar(document.activeElement)) return
    typing.value = picking.value = false
  }, 0)
}
onMounted(() => {
  document.addEventListener('focusin', focusMoved)
  document.addEventListener('focusout', focusLost)
})
onBeforeUnmount(() => {
  document.removeEventListener('focusin', focusMoved)
  document.removeEventListener('focusout', focusLost)
})
// A field that opens takes the focus before this bar listens.
watch(() => props.field, (field) => { if (field !== undefined && document.activeElement === field) typing.value = true }, { immediate: true })

/** Back to the name, and so to the keyboard. */
const back = () => props.field?.focus({ preventScroll: true })

function toLists() {
  if (picking.value) return back()
  picking.value = true
  bar.value?.take()
}

function pick(container: string | undefined) {
  emit('list', container)
  back()
}

function pickDay(event: Event) {
  const { value } = event.target as HTMLInputElement
  // A press on the day it is on takes that off, so the same day from the calendar is left alone and "Clear" presses it.
  if (value !== (props.day ?? '')) emit('day', value === '' ? props.day! : value)
  back()
}

/** The name stays in sight, also in a column low on the page. */
function placed(top: number) {
  void nextTick(() => {
    const at = props.field?.getBoundingClientRect()
    if (at !== undefined && at.bottom > top - 8) props.field?.scrollIntoView({ block: 'center' })
  })
}
</script>

<template>
  <TypingBar v-if="phone && typing" ref="bar" class="new-todo-keys" label="The new to-do" :open="picking" @placed="placed">
    <button v-for="each in days" :key="each.key" type="button" class="typing-chip whole" :aria-pressed="day === each.key" @click="emit('day', each.key)">
      {{ each.name }}
    </button>
    <!-- The date field lies over the chip and takes the tap itself: Safari on iOS opens its picker only for that. -->
    <span class="typing-chip new-todo-day" :class="{ on: other }">
      <Icon name="calendar" :size="18" />
      <span v-if="other" aria-hidden="true">{{ dueLabel(dueOn(other)) }}</span>
      <input type="date" aria-label="Another day" :value="day" @change="pickDay">
    </span>
    <button v-if="lists" type="button" class="typing-chip new-todo-to" :aria-label="`List: ${chosen?.title ?? 'Inbox'}`" :aria-expanded="picking" @click="toLists">
      <Icon v-if="chosen === undefined" name="inbox" :size="16" />
      <span v-else class="new-todo-icon" aria-hidden="true">{{ lookOf(chosen.title).icon }}</span>
      <span>{{ chosen?.title ?? 'Inbox' }}</span>
    </button>
    <template #panel>
      <p class="typing-label">
        List
      </p>
      <div class="new-todo-lists" role="radiogroup" aria-label="List">
        <button v-for="each in places" :key="each.container ?? ''" type="button" role="radio" class="typing-tile" :aria-checked="each.container === list" @click="pick(each.container)">
          <Icon v-if="each.container === undefined" name="inbox" :size="17" />
          <span v-else aria-hidden="true">{{ lookOf(each.title).icon }}</span>
          <span class="new-todo-list">{{ each.title }}</span>
        </button>
      </div>
    </template>
  </TypingBar>
</template>

<style>
.new-todo-keys.new-todo-keys .typing-pill { gap: 6px; }
.new-todo-keys.new-todo-keys .typing-chip { height: 38px; margin: 0; }
.new-todo-keys.new-todo-keys .typing-chip.whole { flex: none; }
.new-todo-keys.new-todo-keys .typing-chip:is([aria-pressed='true'], .on) { background: var(--f2-agent-bg); color: var(--f2-agent); }
.new-todo-keys.new-todo-keys .new-todo-day { position: relative; flex: 0 1 auto; min-width: 38px; padding: 0 10px; }
.new-todo-keys.new-todo-keys .new-todo-to { min-width: 66px; }
.new-todo-keys.new-todo-keys .new-todo-day input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; opacity: 0; font-size: 16px; }
.new-todo-keys.new-todo-keys .new-todo-day:focus-within { outline: 2px solid var(--f2-agent); outline-offset: -2px; }
.new-todo-keys.new-todo-keys .new-todo-icon { flex: none; }
.new-todo-keys.new-todo-keys .new-todo-lists { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.new-todo-keys.new-todo-keys .new-todo-lists .typing-tile { justify-content: flex-start; padding: 0 13px; }
.new-todo-keys.new-todo-keys .new-todo-list { overflow: hidden; text-overflow: ellipsis; }
</style>
