<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { BlockKind, Format, Formatting } from './format'
import { ToolbarButton, ToolbarRoot, ToolbarSeparator, TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from 'reka-ui'
import BarIcon from './BarIcon.vue'
import { BLOCKS, linkAddress } from './format'

/**
 * The formatting controls of a page on a wide screen: a bar floats above the selected text, with icons for its keys,
 * their names and shortcuts on rest, and the Text menu (round v66, frame 517:9759, on the keys and order of v54). With
 * the caret in a link a card under it says where the link goes, with Open, Edit and Remove. Every control writes
 * Markdown, so the page stays a plain file other apps and agents can read. A phone has PhoneBar.vue.
 */
const props = defineProps<{
  state: Formatting
  /** The caret is in a link to a web or email address: show its card instead of the keys. */
  card?: boolean
}>()
const emit = defineEmits<{
  format: [what: Format | BlockKind]
  link: [href: string | undefined]
  mention: [at: DOMRect]
  /** Back to the page without a change: the link field was closed. */
  back: []
}>()

const root = ref<{ $el: HTMLElement }>()
const bar = computed(() => root.value?.$el)
const menu = ref(false)
const linking = ref(false)
const address = ref('')
const wrong = ref(false)
const field = ref<HTMLInputElement>()
const width = ref(0)
const has = (mark: Format) => props.state.marks.includes(mark)
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const keys = (letter: string) => mac ? `⌘${letter}` : `Ctrl ${letter}`
/** The keys of the wide bar, group by group, as the frame orders them. */
const MARKS: { what: Format, icon: 'bold' | 'italic' | 'strike' | 'code', name: string, keys?: string }[] = [
  { what: 'strong', icon: 'bold', name: 'Bold', keys: keys('B') },
  { what: 'emphasis', icon: 'italic', name: 'Italic', keys: keys('I') },
  { what: 'strike', icon: 'strike', name: 'Strikethrough' },
  { what: 'code', icon: 'code', name: 'Code' },
]
const LISTS: { what: BlockKind, icon: 'bullet' | 'ordered' | 'todo' | 'quote', name: string }[] = [
  { what: 'bullet', icon: 'bullet', name: 'List' },
  { what: 'ordered', icon: 'ordered', name: 'Numbered list' },
  { what: 'todo', icon: 'todo', name: 'Checklist' },
  { what: 'quote', icon: 'quote', name: 'Quote' },
]
/** The link's address as the card shows it: without the scheme, which the Open key makes plain anyway. */
const shown = computed(() => (props.state.href ?? '').replace(/^(https?:\/\/|mailto:)/, '').replace(/\/$/, ''))
const showCard = computed(() => props.card === true && !linking.value)
const blockName = computed(() => BLOCKS.find(b => b.kind === props.state.block)?.name ?? 'Text')

/** Above the selection, centered on it and kept on the screen; below it when there is no room above. */
const place = computed(() => {
  const { rect } = props.state
  const room = typeof window === 'undefined' ? 1024 : window.innerWidth
  // The card of a link, and the field opened from it, hang under the caret, so the link stays in view.
  const under = props.card === true
  const wanted = under ? rect.left - 16 : rect.left + rect.width / 2 - width.value / 2
  const left = Math.max(8, Math.min(wanted, room - width.value - 8))
  const top = under || rect.top - 52 < 56 ? rect.bottom + 8 : rect.top - 52
  return { left: `${left}px`, top: `${top}px` }
})

function measure() {
  if (bar.value !== undefined) width.value = bar.value.offsetWidth
}
onMounted(measure)
watch(() => [props.state.rect, linking.value, menu.value, showCard.value], () => void nextTick(measure))

// Cmd or Ctrl and K opens the link field.
watch(() => props.state, (state) => {
  if (state.askLink === true && !linking.value) void openLink()
}, { immediate: true })

async function openLink() {
  menu.value = false
  linking.value = true
  wrong.value = false
  // A selection in a link shows its address, ready to change.
  address.value = props.state.href ?? ''
  await nextTick()
  field.value?.focus()
  field.value?.select()
}

function applyLink() {
  const href = linkAddress(address.value)
  if (href === undefined) {
    wrong.value = true
    return
  }
  linking.value = false
  emit('link', href)
}

function closeLink() {
  linking.value = false
  emit('back')
}

function block(kind: BlockKind) {
  menu.value = false
  emit('format', kind)
}

function mention(event: MouseEvent) {
  emit('mention', (event.currentTarget as HTMLElement).getBoundingClientRect())
}
</script>

<template>
  <ToolbarRoot ref="root" class="format-bar" :class="{ 'link-card': showCard }" :style="place" :aria-label="showCard ? 'Link' : 'Formatting'">
    <form v-if="linking" class="format-link" @submit.prevent="applyLink">
      <label class="format-link-box" :class="{ wrong }">
        <BarIcon name="link" :size="14" />
        <input
          ref="field"
          v-model="address"
          class="format-link-field"
          type="text"
          inputmode="url"
          aria-label="Link address"
          placeholder="Paste or type a link"
          @keydown.esc.prevent="closeLink"
        >
      </label>
      <button type="submit" class="format-key strong">
        {{ has('link') ? 'Save' : 'Link' }}
      </button>
      <button type="button" class="format-key quiet" aria-label="Back to the page" @click="closeLink">
        <BarIcon name="x" :size="14" />
      </button>
      <span v-if="wrong" class="format-wrong" role="alert">Use a web or email address.</span>
    </form>

    <template v-else-if="showCard">
      <span class="link-card-address"><BarIcon name="globe" :size="14" /><span class="link-card-text">{{ shown }}</span></span>
      <ToolbarSeparator class="format-rule" />
      <ToolbarButton as-child>
        <a class="format-key" :href="state.href" target="_blank" rel="noopener noreferrer" @mousedown.prevent><BarIcon name="open" :size="14" />Open</a>
      </ToolbarButton>
      <ToolbarButton class="format-key" aria-label="Edit link" title="Edit link" @mousedown.prevent @click="openLink">
        <BarIcon name="pencil" :size="14" />
      </ToolbarButton>
      <ToolbarButton class="format-key" aria-label="Remove link" title="Remove link" @mousedown.prevent @click="emit('link', undefined)">
        <BarIcon name="unlink" :size="14" />
      </ToolbarButton>
    </template>

    <TooltipProvider v-else :delay-duration="400" :skip-delay-duration="200">
      <ToolbarButton class="format-key text-menu" :aria-expanded="menu" aria-haspopup="menu" @mousedown.prevent @click="menu = !menu">
        {{ blockName }}<BarIcon class="caret" name="chevron" :size="14" />
      </ToolbarButton>
      <ToolbarSeparator class="format-rule" />
      <TooltipRoot v-for="mark in MARKS" :key="mark.what">
        <TooltipTrigger as-child>
          <ToolbarButton class="format-key" :aria-label="mark.name" :aria-pressed="has(mark.what)" @mousedown.prevent @click="emit('format', mark.what)">
            <BarIcon :name="mark.icon" />
          </ToolbarButton>
        </TooltipTrigger>
        <TooltipPortal>
          <TooltipContent class="format-tip" side="bottom" :side-offset="6">
            {{ mark.name }}<kbd v-if="mark.keys">{{ mark.keys }}</kbd>
          </TooltipContent>
        </TooltipPortal>
      </TooltipRoot>
      <ToolbarSeparator class="format-rule" />
      <TooltipRoot>
        <TooltipTrigger as-child>
          <ToolbarButton class="format-key link" aria-label="Link" :aria-pressed="has('link')" @mousedown.prevent @click="openLink">
            <BarIcon name="link" />
          </ToolbarButton>
        </TooltipTrigger>
        <TooltipPortal>
          <TooltipContent class="format-tip" side="bottom" :side-offset="6">
            Link<kbd>{{ keys('K') }}</kbd>
          </TooltipContent>
        </TooltipPortal>
      </TooltipRoot>
      <ToolbarSeparator class="format-rule" />
      <TooltipRoot v-for="list in LISTS" :key="list.what">
        <TooltipTrigger as-child>
          <ToolbarButton class="format-key" :aria-label="list.name" :aria-pressed="state.block === list.what" @mousedown.prevent @click="emit('format', list.what)">
            <BarIcon :name="list.icon" />
          </ToolbarButton>
        </TooltipTrigger>
        <TooltipPortal>
          <TooltipContent class="format-tip" side="bottom" :side-offset="6">
            {{ list.name }}
          </TooltipContent>
        </TooltipPortal>
      </TooltipRoot>
      <ToolbarSeparator class="format-rule" />
      <ToolbarButton class="format-key mention-key" @mousedown.prevent @click="mention">
        <BarIcon name="at" />Mention
      </ToolbarButton>
    </TooltipProvider>

    <div v-if="menu" class="text-menu-list" role="menu" aria-label="Turn into">
      <p class="format-label">
        Turn into
      </p>
      <button
        v-for="b in BLOCKS"
        :key="b.kind"
        type="button"
        role="menuitemradio"
        class="text-menu-item"
        :aria-checked="state.block === b.kind"
        @mousedown.prevent
        @click="block(b.kind)"
      >
        <span class="text-menu-glyph" aria-hidden="true"><BarIcon :name="b.glyph" :size="14" /></span>
        <span class="text-menu-name">{{ b.name }}</span>
        <span v-if="state.block === b.kind" class="text-menu-check" aria-hidden="true"><BarIcon name="check" :size="14" /></span>
      </button>
    </div>
  </ToolbarRoot>
</template>
