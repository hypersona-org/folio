<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useEventListener } from '@vueuse/core'

// The name of a new to-do in a column of the board. What is typed stays in here until it is added, so a key does not
// draw every card again.
const props = defineProps<{
  /** What was typed in another column and not added yet: it comes along. */
  words: string
}>()
const emit = defineEmits<{ add: [name: string], words: [words: string], close: [] }>()

const draft = ref(props.words)
const field = ref<HTMLInputElement>()
const focus = () => field.value?.focus()
onMounted(focus)
defineExpose({ focus })

function add() {
  const name = draft.value.trim()
  draft.value = ''
  emit('words', '')
  emit('add', name)
}

function cancel() {
  draft.value = ''
  emit('words', '')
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
    if (field.value && draft.value.trim() === '' && document.activeElement !== field.value) emit('close')
  })
  if (pressing) window.addEventListener('pointerup', close, { once: true })
  else close()
}
</script>

<template>
  <form class="card-new" @submit.prevent="add">
    <input ref="field" v-model="draft" aria-label="Name of the new to-do" placeholder="Name of the to-do" maxlength="500" @input="emit('words', draft)" @keydown.esc="cancel" @blur="leave">
  </form>
</template>
