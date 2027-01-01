<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Icon from '@/components/Icon.vue'
import { dueLabel } from '@/dates'
import type { Quick } from './quick'
import { quick } from './quick'

// The line at the top of To-dos: a name, with a day at its end. What is typed stays in here until it is added, so a key
// does not draw every to-do on the page again.
defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ add: [name: string, due?: string] }>()

const line = ref('')
/** The person said the day at the end of the line belongs to the name. */
const literal = ref(false)
const field = ref<HTMLInputElement>()
const said = computed<Quick>(() => literal.value ? { name: line.value.trim() } : quick(line.value))
watch(line, now => {
  if (now.trim() === '') literal.value = false
})

function add() {
  const { name, due } = said.value
  line.value = ''
  emit('add', name, due)
}

const focus = () => field.value?.focus()
defineExpose({ focus })
</script>

<template>
  <form class="add-bar" @submit.prevent="add">
    <Icon name="plus" />
    <input ref="field" v-model="line" aria-label="Add a to-do" placeholder="Add one, such as “Call the printer tomorrow”" maxlength="500" autocomplete="off" :disabled="disabled">
    <button v-if="said.due" type="button" class="due-chip add-day" :aria-label="`Due ${dueLabel(said.due)}. Keep the day in the name instead`" @click="literal = true; focus()">
      <Icon name="calendar" :size="13" />{{ dueLabel(said.due) }}<Icon name="close" :size="12" />
    </button>
    <button v-if="said.name" type="submit" class="add-button">
      Add
    </button>
  </form>
</template>
