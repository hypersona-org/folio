<script setup lang="ts">
import { ref } from 'vue'
import { useDroppable } from '@dnd-kit/vue'

/** One column of the board as a place to drop a card: by mouse, by touch or with the keyboard. */
const props = defineProps<{ id: string, disabled?: boolean }>()
const element = ref<HTMLElement>()
const { isDropTarget } = useDroppable({ id: () => props.id, disabled: () => props.disabled === true, element })
</script>

<template>
  <section ref="element" class="column" :class="{ over: isDropTarget }">
    <slot />
  </section>
</template>
