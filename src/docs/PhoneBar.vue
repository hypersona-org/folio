<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TypingBar from '@/components/TypingBar.vue'
import BarIcon from './BarIcon.vue'
import type { TurnKind } from './blocks'
import type { Format, Formatting } from './format'
import { BLOCKS, linkAddress } from './format'
import type { IconName } from './icons'

/**
 * The bar above the keyboard while a page is typed in on a phone (round v336, screens 1 to 6). With only the caret it
 * has Plus, Aa and the keys used most; with words chosen it has their marks. Aa and Plus open a panel in place of the
 * keyboard, and a link is typed in the bar itself. Every key writes Markdown, as the bar of a wide screen does.
 */
const props = defineProps<{ state: Formatting }>()
const emit = defineEmits<{
  format: [what: Format]
  turn: [kind: TurnKind]
  add: [what: TurnKind | 'table' | 'divider']
  link: [href: string | undefined]
  mention: []
  picture: []
  todos: []
  /** What a key does with the block the caret is in. After up and down the panel stays, to go on. */
  block: [action: 'copy' | 'up' | 'down' | 'delete']
  /** `away`: the panel stays open, so the page must not take the focus back. */
  undo: [away: boolean]
  /** The focus is in the bar: the page draws the caret or the chosen words itself until it is back. */
  hold: [on: boolean]
  /** Back to the page without a change, and so to the keyboard. */
  back: []
  /** The person pressed somewhere that is neither the page nor the bar. */
  left: []
  placed: [top: number]
}>()

const MARKS: { what: Format, icon: IconName, name: string }[] = [
  { what: 'strong', icon: 'bold', name: 'Bold' },
  { what: 'emphasis', icon: 'italic', name: 'Italic' },
  { what: 'strike', icon: 'strike', name: 'Strikethrough' },
  { what: 'code', icon: 'code', name: 'Code' },
]
const SIZES: { kind: TurnKind, name: string, look: string }[] = [
  { kind: 'text', name: 'Text', look: 'text' },
  { kind: 'h1', name: 'Large', look: 'large' },
  { kind: 'h2', name: 'Heading', look: 'heading' },
  { kind: 'h3', name: 'Small', look: 'small' },
]
const LISTS: { kind: TurnKind, name: string, icon: IconName }[] = [
  { kind: 'bullet', name: 'List', icon: 'bullet' },
  { kind: 'ordered', name: 'Numbered', icon: 'ordered' },
  { kind: 'todo', name: 'Checklist', icon: 'todo' },
  { kind: 'toggle', name: 'Toggle', icon: 'toggle' },
]
const BOXES: { kind: TurnKind, name: string, icon: IconName }[] = [
  { kind: 'callout', name: 'Callout', icon: 'info' },
  { kind: 'quote', name: 'Quote', icon: 'quote' },
  { kind: 'codeblock', name: 'Code', icon: 'code' },
]
const MINE = [
  { action: 'copy', icon: 'copy', name: 'Copy' },
  { action: 'up', icon: 'up', name: 'Up' },
  { action: 'down', icon: 'down', name: 'Down' },
  { action: 'delete', icon: 'trash', name: 'Delete' },
] as const
const WRITE: { what: TurnKind | 'table' | 'divider', name: string, icon: IconName }[][] = [
  [
    { what: 'h2', name: 'Heading', icon: 'h2' },
    { what: 'bullet', name: 'List', icon: 'bullet' },
    { what: 'todo', name: 'Checklist', icon: 'todo' },
    { what: 'toggle', name: 'Toggle', icon: 'toggle' },
  ],
  [
    { what: 'callout', name: 'Callout', icon: 'info' },
    { what: 'quote', name: 'Quote', icon: 'quote' },
    { what: 'table', name: 'Table', icon: 'table' },
    { what: 'divider', name: 'Divider', icon: 'divider' },
  ],
]

const bar = ref<InstanceType<typeof TypingBar>>()
const panel = ref<'aa' | 'plus'>()
const linking = ref(false)
const address = ref('')
const wrong = ref(false)
const field = ref<HTMLInputElement>()
const has = (mark: Format) => props.state.marks.includes(mark)
const is = (kind: TurnKind) => props.state.kind === kind
/** What the line can become: a table and a divider nothing else, and a line with a link or a picture no code. */
const can = (kind: TurnKind) => props.state.kind !== undefined && (kind !== 'codeblock' || props.state.noCode !== true)
const kindName = computed(() => {
  const { kind } = props.state
  if (kind === 'callout') return 'Callout'
  if (kind === 'toggle') return 'Toggle'
  return BLOCKS.find(each => each.kind === (kind ?? props.state.block))?.name ?? 'Text'
})

function open(which: 'aa' | 'plus') {
  if (panel.value === which) {
    close()
    emit('back')
    return
  }
  panel.value = which
  emit('hold', true)
  bar.value?.take()
}

function close() {
  panel.value = undefined
  linking.value = false
  wrong.value = false
  emit('hold', false)
}

/** A key that is done: the panel goes, and what the key does brings the caret and the keyboard back in the same tap. */
function then(run: () => void) {
  close()
  run()
}

function turn(kind: TurnKind) {
  if (can(kind)) then(() => emit('turn', kind))
}

/** Opens something of its own. The page has the caret first, so that is where the person is when it closes. */
function bring(run: () => void) {
  close()
  emit('back')
  run()
}

function onBlock(action: 'copy' | 'up' | 'down' | 'delete') {
  if (action === 'up' || action === 'down') emit('block', action)
  else then(() => emit('block', action))
}

function undo() {
  if (props.state.undo === true) emit('undo', panel.value !== undefined)
}

async function openLink() {
  panel.value = undefined
  linking.value = true
  wrong.value = false
  address.value = props.state.href ?? ''
  emit('hold', true)
  await nextTick()
  field.value?.focus({ preventScroll: true })
  field.value?.select()
}
// Cmd or Ctrl and K on a keyboard that is connected to the phone.
watch(() => props.state, (state) => {
  if (state.askLink === true && !linking.value) void openLink()
}, { immediate: true })

function applyLink() {
  const href = linkAddress(address.value)
  wrong.value = href === undefined
  if (href !== undefined) then(() => emit('link', href))
}

/** The focus went to the page by a tap in the text, or to nothing by a tap beside it. */
function focusMoved(event: FocusEvent) {
  if (panel.value === undefined && !linking.value) return
  if ((event.target as Element).closest?.('.typing-bar') == null) close()
}
function focusLost() {
  setTimeout(() => {
    if (panel.value === undefined && !linking.value) return
    // Another app or tab is in front: the person comes back to the bar as it was.
    if (!document.hasFocus() || document.activeElement !== document.body) return
    close()
    emit('left')
  }, 0)
}
onMounted(() => {
  document.addEventListener('focusin', focusMoved)
  document.addEventListener('focusout', focusLost)
})
onBeforeUnmount(() => {
  document.removeEventListener('focusin', focusMoved)
  document.removeEventListener('focusout', focusLost)
  if (panel.value !== undefined || linking.value) emit('hold', false)
})
</script>

<template>
  <TypingBar ref="bar" label="Formatting" :open="panel !== undefined" @placed="top => emit('placed', top)">
    <template #over>
      <p v-if="linking && wrong" class="typing-said" role="alert">
        Use a web or email address.
      </p>
    </template>

    <form v-if="linking" class="phone-link" @submit.prevent="applyLink">
      <label class="typing-field">
        <BarIcon name="link" :size="18" />
        <input
          ref="field"
          v-model="address"
          type="text"
          inputmode="url"
          autocapitalize="off"
          autocomplete="off"
          aria-label="Link address"
          placeholder="Paste or type a link"
          @keydown.esc.prevent="then(() => emit('back'))"
        >
      </label>
      <button v-if="has('link')" type="button" class="typing-key" aria-label="Remove link" @click="then(() => emit('link', undefined))">
        <BarIcon name="unlink" :size="20" />
      </button>
      <button type="submit" class="typing-go">
        {{ has('link') ? 'Save' : 'Link' }}
      </button>
      <button type="button" class="typing-key quiet" aria-label="Back to the page" @click="then(() => emit('back'))">
        <BarIcon name="x" :size="20" />
      </button>
    </form>

    <template v-else-if="!state.empty">
      <button type="button" class="typing-chip" :aria-expanded="panel === 'aa'" aria-haspopup="menu" @click="open('aa')">
        <span>{{ kindName }}</span><BarIcon name="chevron" :size="16" />
      </button>
      <button v-for="mark in MARKS" :key="mark.what" type="button" class="typing-key" :aria-label="mark.name" :aria-pressed="has(mark.what)" @click="then(() => emit('format', mark.what))">
        <BarIcon :name="mark.icon" :size="20" />
      </button>
      <button type="button" class="typing-key" aria-label="Link" :aria-pressed="has('link')" @click="openLink">
        <BarIcon name="link" :size="20" />
      </button>
    </template>

    <template v-else>
      <button type="button" class="typing-key main" :aria-label="panel === 'plus' ? 'Back to the keyboard' : 'Add'" @click="open('plus')">
        <BarIcon :name="panel === 'plus' ? 'x' : 'plus'" :size="20" />
      </button>
      <button type="button" class="typing-key" aria-label="Text style" :aria-expanded="panel === 'aa'" @click="open('aa')">
        <BarIcon name="style" :size="22" />
      </button>
      <button type="button" class="typing-key" aria-label="Checklist" :aria-pressed="is('todo')" @click="then(() => emit('turn', 'todo'))">
        <BarIcon name="todo" :size="20" />
      </button>
      <button type="button" class="typing-key" aria-label="List" :aria-pressed="is('bullet')" @click="then(() => emit('turn', 'bullet'))">
        <BarIcon name="bullet" :size="20" />
      </button>
      <button type="button" class="typing-key" aria-label="Picture" @click="bring(() => emit('picture'))">
        <BarIcon name="image" :size="20" />
      </button>
      <button type="button" class="typing-key" aria-label="Mention a person" @click="bring(() => emit('mention'))">
        <BarIcon name="at" :size="20" />
      </button>
      <span class="typing-grow" />
      <span class="typing-rule" />
      <button type="button" class="typing-key" aria-label="Undo" :aria-disabled="state.undo !== true" @click="undo">
        <BarIcon name="undo" :size="20" />
      </button>
    </template>

    <template #panel>
      <template v-if="panel === 'aa'">
        <div class="typing-group">
          <button v-for="mark in MARKS" :key="mark.what" type="button" class="typing-tile" :aria-label="mark.name" :aria-pressed="has(mark.what)" @click="then(() => emit('format', mark.what))">
            <BarIcon :name="mark.icon" :size="20" />
          </button>
          <button type="button" class="typing-tile" aria-label="Link" :aria-pressed="has('link')" @click="openLink">
            <BarIcon name="link" :size="20" />
          </button>
        </div>
        <div role="group" aria-label="Turn into">
          <div class="typing-row">
            <button v-for="size in SIZES" :key="size.kind" type="button" class="typing-tile" :class="`size-${size.look}`" :aria-pressed="is(size.kind)" :aria-disabled="!can(size.kind)" @click="turn(size.kind)">
              {{ size.name }}
            </button>
          </div>
          <div class="typing-row">
            <button v-for="list in LISTS" :key="list.kind" type="button" class="typing-tile up" :aria-pressed="is(list.kind)" :aria-disabled="!can(list.kind)" @click="turn(list.kind)">
              <BarIcon :name="list.icon" :size="19" />{{ list.name }}
            </button>
          </div>
          <div class="typing-row">
            <button v-for="box in BOXES" :key="box.kind" type="button" class="typing-tile" :aria-label="box.kind === 'codeblock' ? 'Code block' : undefined" :aria-pressed="is(box.kind)" :aria-disabled="!can(box.kind)" @click="turn(box.kind)">
              <BarIcon :name="box.icon" :size="18" />{{ box.name }}
            </button>
          </div>
        </div>
        <div class="typing-row" role="group" aria-label="This block">
          <button v-for="each in MINE" :key="each.action" type="button" class="typing-tile quiet" :class="{ red: each.action === 'delete' }" @click="onBlock(each.action)">
            <BarIcon :name="each.icon" :size="17" />{{ each.name }}
          </button>
        </div>
      </template>
      <template v-else>
        <p class="typing-label">
          From your Hypersona
        </p>
        <div class="typing-row">
          <button type="button" class="typing-tile own blue" @click="bring(() => emit('todos'))">
            <BarIcon name="listTodo" :size="22" />To-dos
          </button>
          <button type="button" class="typing-tile own green" @click="bring(() => emit('picture'))">
            <BarIcon name="image" :size="22" />Picture
          </button>
          <button type="button" class="typing-tile own orange" @click="bring(() => emit('mention'))">
            <BarIcon name="at" :size="22" />Person
          </button>
        </div>
        <p class="typing-label">
          Write
        </p>
        <div v-for="(row, at) in WRITE" :key="at" class="typing-row">
          <button v-for="each in row" :key="each.what" type="button" class="typing-tile up" @click="then(() => emit('add', each.what))">
            <BarIcon :name="each.icon" :size="19" />{{ each.name }}
          </button>
        </div>
      </template>
    </template>
  </TypingBar>
</template>

<style scoped>
.phone-link {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
}

.phone-link .typing-key { min-width: 40px; }
.typing-bar.typing-bar .phone-link .typing-key { color: var(--f2-faint); }

.typing-bar.typing-bar .size-text { font-weight: 400; font-size: 15px; }
.typing-bar.typing-bar .size-large { font: 700 21px/24px var(--f2-display-font); letter-spacing: -0.4px; }
.typing-bar.typing-bar .size-heading { font: 700 17px/22px var(--f2-display-font); }
.typing-bar.typing-bar .size-small { font-weight: 600; font-size: 15px; }
</style>
