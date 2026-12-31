<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import BarIcon from './BarIcon.vue'
import type { BlockAction, TurnKind } from './blocks'
import { TURNS } from './format'

/**
 * The menu of one block (screen 1.4 of round v326), opened from the grip beside it or with Cmd or Ctrl and /: turn it
 * into another kind, copy it, move it up or down, delete it.
 */
export interface BlockMenuFor {
  pos: number
  at: DOMRect
  kind?: TurnKind
  turns: TurnKind[]
  up: boolean
  down: boolean
}
const props = defineProps<{ block: BlockMenuFor }>()
const emit = defineEmits<{ act: [action: BlockAction], close: [] }>()

const menu = ref<HTMLElement>()
const turning = ref(false)
const height = ref(0)
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const keys = (arrow: string) => mac ? `⇧⌘${arrow}` : `Ctrl Shift ${arrow}`
const items = computed(() => [
  { action: 'copy' as const, name: 'Duplicate', icon: 'copy' as const, off: false },
  { action: 'up' as const, name: 'Move up', icon: 'up' as const, off: !props.block.up, keys: keys('↑') },
  { action: 'down' as const, name: 'Move down', icon: 'down' as const, off: !props.block.down, keys: keys('↓') },
  { action: 'delete' as const, name: 'Delete', icon: 'trash' as const, off: false },
])
const turns = computed(() => TURNS.filter(each => props.block.turns.includes(each.kind)))
const now = computed(() => TURNS.find(each => each.kind === props.block.kind))

/** Under the grip, or as far up as it takes to stay on the screen. */
const place = computed(() => ({
  left: `${Math.max(8, Math.min(props.block.at.left, window.innerWidth - 248))}px`,
  top: `${Math.max(8, Math.min(props.block.at.bottom + 4, window.innerHeight - height.value - 8))}px`,
}))
const buttons = () => [...menu.value!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
async function settle() {
  await nextTick()
  height.value = menu.value?.offsetHeight ?? 0
  buttons()[0]?.focus({ preventScroll: true })
}
onMounted(settle)
function turn(on: boolean) {
  turning.value = on
  void settle()
}
function step(by: number) {
  const all = buttons()
  const at = all.indexOf(document.activeElement as HTMLButtonElement)
  all[(at + by + all.length) % all.length]?.focus()
}
</script>

<template>
  <div class="block-menu-scrim" @mousedown.prevent="emit('close')" />
  <div
    ref="menu"
    class="block-menu"
    role="menu"
    aria-label="This block"
    :style="place"
    @keydown.esc.stop.prevent="emit('close')"
    @keydown.down.prevent="step(1)"
    @keydown.up.prevent="step(-1)"
    @keydown.tab.prevent="step($event.shiftKey ? -1 : 1)"
    @keydown.left.prevent="turning && turn(false)"
  >
    <template v-if="turning">
      <button type="button" role="menuitem" class="block-menu-item back" @click="turn(false)">
        <BarIcon class="to-left" name="chevron" /><span>Turn into</span>
      </button>
      <button
        v-for="each in turns"
        :key="each.kind"
        type="button"
        role="menuitemradio"
        class="block-menu-item"
        :aria-checked="each.kind === block.kind"
        @click="emit('act', { turn: each.kind })"
      >
        <BarIcon :name="each.glyph" /><span>{{ each.name }}</span><BarIcon v-if="each.kind === block.kind" class="end" name="check" />
      </button>
    </template>
    <template v-else>
      <button v-if="now" type="button" role="menuitem" class="block-menu-item" aria-haspopup="menu" @click="turn(true)" @keydown.right.prevent="turn(true)">
        <BarIcon :name="now.glyph" /><span>Turn into</span><BarIcon class="end to-right" name="chevron" />
      </button>
      <button v-for="item in items" :key="item.name" type="button" role="menuitem" class="block-menu-item" :disabled="item.off" @click="emit('act', item.action)">
        <BarIcon :name="item.icon" /><span>{{ item.name }}</span><kbd v-if="item.keys">{{ item.keys }}</kbd>
      </button>
    </template>
  </div>
</template>
