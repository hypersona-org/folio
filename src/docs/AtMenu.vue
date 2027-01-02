<script setup lang="ts">
import { computed, ref } from 'vue'
import Icon from '@/components/Icon.vue'
import type { Person } from './library'
import type { MenuKey } from './linemenu'
import { useCurrent, useLineMenu } from './linemenu'
import type { AtChoice, PageLink } from './pagelinks'
import { atChoices } from './pagelinks'

/**
 * The list under an `@` in the text (round v342, screen 3): the pages to link to, then the people to mention. What is typed
 * stays in the page and filters it; the arrow keys and Enter pick from it.
 */
const props = defineProps<{
  at: DOMRect
  query: string
  pages: readonly PageLink[]
  people: readonly Person[]
  /** A key the editor passed on while the list is open. Bumped with a counter, so the same key twice counts twice. */
  pressed?: { key: MenuKey, n: number }
}>()
const emit = defineEmits<{ pick: [choice: AtChoice], close: [] }>()

const found = computed(() => atChoices(props.query, props.pages, props.people))
const choices = computed<AtChoice[]>(() => [...found.value.pages.map(page => ({ page })), ...found.value.people.map(person => ({ person }))])
const menu = ref<HTMLElement>()
const current = useCurrent(menu, () => props.pressed, () => props.query, {
  count: () => choices.value.length,
  pick: at => emit('pick', choices.value[at]!),
  close: () => emit('close'),
})
const place = useLineMenu(menu, () => ({ at: props.at, query: props.query }), screen => ({ width: screen <= 760 ? screen - 24 : 330, margin: 12 }))
</script>

<template>
  <div ref="menu" class="slash-menu at-menu" role="listbox" aria-label="Link or mention" :style="place" @mousedown.prevent>
    <template v-for="(choice, index) in choices" :key="'page' in choice ? choice.page.id : choice.person.id">
      <p v-if="index === 0 || index === found.pages.length" class="format-label">
        {{ 'page' in choice ? 'Pages' : 'People' }}
      </p>
      <button
        type="button"
        role="option"
        class="slash-item"
        :class="{ current: index === current }"
        :aria-selected="index === current"
        @mouseenter="current = index"
        @click="emit('pick', choice)"
      >
        <template v-if="'page' in choice">
          <span v-if="choice.page.icon" class="at-icon" aria-hidden="true">{{ choice.page.icon }}</span>
          <Icon v-else class="slash-glyph" name="page" :size="17" />
          <span class="at-name">{{ choice.page.title }}</span>
          <span v-if="choice.page.within" class="at-within">in {{ choice.page.within }}</span>
        </template>
        <template v-else>
          <Icon class="slash-glyph" name="at" :size="17" />
          <span class="at-name">{{ choice.person.name }}</span>
        </template>
      </button>
    </template>
  </div>
</template>
