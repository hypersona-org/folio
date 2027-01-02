<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import Icon from '@/components/Icon.vue'
import type { IconName } from '@/components/icons'

/**
 * The menu of the open page (round v342, screens 4 and 3 on a phone): under its button, and on a phone a sheet from the
 * bottom. Docs closes it after a press beside it.
 */
export type PageAction = 'share' | 'link' | 'rename' | 'picture' | 'todos' | 'deck' | 'delete'
const props = defineProps<{
  /** False until the page is stored: then it has no address yet to copy or to share. */
  stored: boolean
  /** Where the person sees which apps may read the page. */
  access: string
  phone: boolean
}>()
const emit = defineEmits<{ act: [action: PageAction], close: [] }>()

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
interface Item { action: PageAction | 'access', name: string, icon: IconName, keys?: string }
const groups = computed<Item[][]>(() => [
  props.stored
    ? [
        // The bar on top of a wide screen has a Share button of its own.
        ...(props.phone ? [{ action: 'share' as const, name: 'Share', icon: 'people' as const }] : []),
        { action: 'link' as const, name: 'Copy link', icon: 'copy' as const, ...(props.phone ? {} : { keys: mac ? '⌘ ⇧ C' : 'Ctrl Shift C' }) },
      ]
    : [],
  [
    { action: 'rename' as const, name: 'Rename', icon: 'pencil' as const },
    { action: 'picture' as const, name: 'Add a picture', icon: 'picture' as const },
    { action: 'todos' as const, name: 'Link to-dos', icon: 'todos' as const },
    { action: 'deck' as const, name: 'Link slides', icon: 'deck' as const },
    { action: 'access' as const, name: 'Who can see this page', icon: 'eye' as const },
  ],
  [{ action: 'delete' as const, name: 'Delete', icon: 'delete' as const }],
].filter(group => group.length > 0))

const menu = ref<HTMLElement>()
const items = () => [...menu.value!.querySelectorAll<HTMLElement>('[role=menuitem]')]
onMounted(() => void nextTick(() => items()[0]?.focus({ preventScroll: true })))
function step(by: number) {
  const all = items()
  const at = all.indexOf(document.activeElement as HTMLElement)
  all[(at + by + all.length) % all.length]?.focus()
}
</script>

<template>
  <div v-if="phone" class="page-menu-veil" @click="emit('close')" />
  <div
    ref="menu"
    class="more-menu"
    :class="{ sheet: phone }"
    role="menu"
    aria-label="This page"
    @keydown.esc.stop.prevent="emit('close')"
    @keydown.down.prevent="step(1)"
    @keydown.up.prevent="step(-1)"
    @keydown.tab.prevent="step($event.shiftKey ? -1 : 1)"
  >
    <template v-for="(group, index) in groups" :key="index">
      <hr v-if="index > 0">
      <template v-for="item in group" :key="item.action">
        <a v-if="item.action === 'access'" role="menuitem" class="block-menu-item menu-access" :href="access" target="_blank" rel="noopener" @click="emit('close')">
          <Icon :name="item.icon" /><span>{{ item.name }}</span>
        </a>
        <button v-else type="button" role="menuitem" class="block-menu-item" :class="`menu-${item.action}`" @click="emit('act', item.action)">
          <Icon :name="item.icon" /><span>{{ item.name }}</span><kbd v-if="item.keys">{{ item.keys }}</kbd>
        </button>
      </template>
    </template>
  </div>
</template>
