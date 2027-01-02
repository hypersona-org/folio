<script setup lang="ts">
import Icon from '@/components/Icon.vue'
import { computed, ref } from 'vue'
import type { SlashItem } from './format'
import { slashMatches } from './format'
import type { MenuKey } from './linemenu'
import { useCurrent, useLineMenu } from './linemenu'

/**
 * The menu that opens on `/` at the start of an empty line (screen 1.4 of round v326): the blocks to write with, then what can come
 * from the person's Hypersona. Typing after the `/` filters it; the arrow keys and Enter pick from it.
 */
const props = defineProps<{
  at: DOMRect
  query: string
  items?: SlashItem[]
  /** A key the editor passed on while the menu is open. Bumped with a counter, so the same key twice counts twice. */
  pressed?: { key: MenuKey, n: number }
}>()
const emit = defineEmits<{ pick: [item: SlashItem], close: [] }>()

const found = computed(() => slashMatches(props.query, props.items))
const groups = computed(() => ([['write', 'Write'], ['hypersona', 'From your Hypersona']] as const)
  .map(([id, name]) => ({ id, name, items: found.value.filter(i => i.group === id) })).filter(group => group.items.length > 0))
const menu = ref<HTMLElement>()
const current = useCurrent(menu, () => props.pressed, () => props.query, {
  count: () => found.value.length,
  pick: at => emit('pick', found.value[at]!),
  close: () => emit('close'),
})
const place = useLineMenu(menu, () => ({ at: props.at, query: props.query }), () => ({ width: 320, margin: 8 }))
const indexOf = (item: SlashItem) => found.value.indexOf(item)
/** An entry's own class. Prefixed: the suite's style sheets share one page, and Tasks styles a bare `.todos`. */
const kind = (item: SlashItem) => `slash-${item.id}`
</script>

<template>
  <div ref="menu" class="slash-menu" role="listbox" aria-label="Insert" :style="place" @mousedown.prevent>
    <template v-for="group in groups" :key="group.id">
      <p class="format-label">
        {{ group.name }}
      </p>
      <button
        v-for="item in group.items"
        :key="item.id"
        type="button"
        role="option"
        class="slash-item"
        :class="[{ current: indexOf(item) === current }, kind(item)]"
        :aria-selected="indexOf(item) === current"
        @mouseenter="current = indexOf(item)"
        @click="emit('pick', item)"
      >
        <Icon class="slash-glyph" :name="item.glyph" :size="18" />
        <span class="slash-text"><span class="slash-name">{{ item.name }}</span><span class="slash-hint">{{ item.hint }}</span></span>
      </button>
    </template>
    <p v-if="found.length === 0" class="picker-empty">
      Nothing by that name. Esc closes this.
    </p>
  </div>
</template>
