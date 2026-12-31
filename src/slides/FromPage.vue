<script lang="ts">
/** A page that can become slides. */
export interface PageChoice {
  id: string
  title: string
  icon?: string
}
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import Icon from '@/components/Icon.vue'
import { found } from '@/suite/switcher'

// Picks the page whose headings become slides (round v326, screens 5.1 and 5.2).
const props = defineProps<{ pages: readonly PageChoice[], edged?: boolean, small?: boolean }>()
const emit = defineEmits<{ pick: [id: string] }>()

const open = ref(false)
const typed = ref('')
/** A short list needs no field to look through it. */
const MANY = 8
const shown = computed(() => props.pages.filter(page => found(page.title, typed.value)))

function pick(id: string) {
  open.value = false
  emit('pick', id)
}
</script>

<template>
  <Popover v-model:open="open" @update:open="typed = ''">
    <PopoverTrigger class="desk-tool" :class="{ edged, square: small }" :aria-label="small ? 'From a page' : undefined" title="Every heading of a page becomes a slide">
      <Icon name="page-plus" :size="16" /><span v-if="!small">From a page</span>
    </PopoverTrigger>
    <PopoverContent align="start" class="from-page" aria-label="From a page">
      <h2>Every heading becomes a slide</h2>
      <input v-if="pages.length > MANY" v-model="typed" type="text" placeholder="Find a page" aria-label="Find a page">
      <ul>
        <li v-for="page in shown" :key="page.id">
          <button type="button" @click="pick(page.id)">
            <span v-if="page.icon" class="from-page-icon">{{ page.icon }}</span>
            <Icon v-else name="page" :size="16" />
            <span class="from-page-name">{{ page.title }}</span>
          </button>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>
