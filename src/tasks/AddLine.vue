<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import Icon from '@/components/Icon.vue'
import { dueLabel, dueToInput } from '@/dates'
import type { List } from '@/notebook'
import { dueOn } from './arrange'
import NewTodoKeys from './NewTodoKeys.vue'
import type { Quick } from './quick'
import { quick } from './quick'

// The line at the top of To-dos: a name, with a day at its end. What is typed stays in here until it is added, so a key
// does not draw every to-do on the page again.
const props = defineProps<{
  disabled: boolean
  /** The day it gets where none is said, as `YYYY-MM-DD`: today, where the page shows only what has a day. */
  day?: string
  lists: List[]
  /** The list that is open, or undefined for the Inbox. */
  list: string | undefined
}>()
const emit = defineEmits<{ add: [name: string, due: string | undefined, list: string | undefined] }>()

const phone = useMediaQuery('(max-width: 899px)')

const line = ref('')
/** The person said the day at the end of the line belongs to the name. */
const literal = ref(false)
const field = ref<HTMLInputElement>()
const said = computed<Quick>(() => literal.value ? { name: line.value.trim() } : quick(line.value))
watch(line, now => {
  if (now.trim() === '') literal.value = false
})

/** The day pressed in the bar of a phone. It wins over a day in the words. */
const picked = ref<string>()
const day = computed(() => picked.value ?? (said.value.due === undefined ? props.day : dueToInput(said.value.due)))
/** The list picked there stays for the next to-do, until another list is opened. */
const to = ref(props.list)
watch(() => props.list, (list) => { to.value = list })

/** Puts the to-do on a day, or takes it off the day it was on. */
function pickDay(key: string) {
  const off = day.value === key
  picked.value = off ? undefined : key
  if (off && said.value.due !== undefined) literal.value = true
}

function add() {
  const { name, due } = said.value
  if (name === '') return
  const on = picked.value === undefined ? due : dueOn(picked.value)
  line.value = ''
  picked.value = undefined
  emit('add', name, on, to.value)
}

const focus = () => field.value?.focus()
defineExpose({ focus })
</script>

<template>
  <form class="add-bar" @submit.prevent="add">
    <Icon name="plus" />
    <input ref="field" v-model="line" aria-label="Add a to-do" :placeholder="phone ? 'Add a to-do' : 'Add one, such as “Call the printer tomorrow”'" maxlength="500" autocomplete="off" enterkeyhint="done" :disabled="disabled">
    <button v-if="said.due" type="button" class="due-chip add-day" :aria-label="`Due ${dueLabel(said.due)}. Keep the day in the name instead`" @click="literal = true; focus()">
      <Icon name="calendar" :size="13" />{{ dueLabel(said.due) }}<Icon name="close" :size="12" />
    </button>
    <button v-if="said.name" type="submit" class="add-button">
      Add
    </button>
    <NewTodoKeys :field="field" :day="day" :lists="lists" :list="to" @day="pickDay" @list="to = $event" />
  </form>
</template>
