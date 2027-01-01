<script setup lang="ts">
import { ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { dueOn } from './arrange'
import NewTodoKeys from './NewTodoKeys.vue'

export interface Typed { words: string, day?: string }

// The name of a new to-do in a column of the board. What is typed stays in here until it is added, so a key does not
// draw every card again.
const props = defineProps<{
  /** What was typed in another column and not added yet, with the day pressed for it: it comes along. */
  typed: Typed
  /** The day it gets where none is pressed, as `YYYY-MM-DD`. */
  day?: string
}>()
const emit = defineEmits<{ add: [name: string, due: string | undefined], typed: [typed: Typed], close: [] }>()

const draft = ref(props.typed.words)
const field = ref<HTMLInputElement>()
const focus = () => field.value?.focus()
defineExpose({ focus })

/** The day pressed in the bar of a phone. */
const picked = ref(props.typed.day)
const pickDay = (key: string) => { picked.value = picked.value === key ? undefined : key }
watch([draft, picked], () => emit('typed', { words: draft.value, day: picked.value }), { flush: 'sync' })

function add() {
  const name = draft.value.trim()
  if (name === '') return
  const due = picked.value === undefined ? undefined : dueOn(picked.value)
  draft.value = ''
  picked.value = undefined
  emit('add', name, due)
}

function cancel() {
  draft.value = ''
  picked.value = undefined
  emit('close')
}

let pressing = false
useEventListener(window, 'pointerdown', () => { pressing = true }, { capture: true })
useEventListener(window, ['pointerup', 'pointercancel'], () => { pressing = false }, { capture: true })

/**
 * Closes the empty field once the person is somewhere else. Enter keeps it open for the next to-do. A press that took
 * the focus ends first: closing moves the cards up, and the click would land on another one.
 */
function leave() {
  const close = () => setTimeout(() => {
    if (field.value && draft.value.trim() === '' && document.activeElement !== field.value && document.activeElement?.closest('.typing-bar') == null) emit('close')
  })
  if (pressing) window.addEventListener('pointerup', close, { once: true })
  else close()
}
</script>

<template>
  <form class="card-new" @submit.prevent="add">
    <input ref="field" v-model="draft" aria-label="Name of the new to-do" placeholder="Name of the to-do" maxlength="500" @keydown.esc="cancel" @blur="leave">
    <NewTodoKeys :field="field" :day="picked ?? day" @day="pickDay" />
  </form>
</template>
