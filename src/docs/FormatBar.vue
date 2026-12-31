<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BlockKind, Format, Formatting } from './format'
import { ToolbarButton, ToolbarRoot, ToolbarSeparator, TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from 'reka-ui'
import BarIcon from './BarIcon.vue'
import { BLOCKS, linkAddress } from './format'

/**
 * The formatting controls of a page. On a wide screen a bar floats above the selected text, with icons for its keys,
 * their names and shortcuts on rest, and the Text menu (round v66, frame 517:9759, on the keys and order of v54). With
 * the caret in a link a card under it says where the link goes, with Open, Edit and Remove. On a phone one row sits
 * above the keyboard while the page is being typed in (v54, frame 467:8946). Every control writes Markdown, so the page
 * stays a plain file other apps and agents can read.
 */
const props = defineProps<{
  state: Formatting
  phone: boolean
  /** The caret is in a link to a web or email address: show its card instead of the keys. */
  card?: boolean
}>()
const emit = defineEmits<{
  format: [what: Format | BlockKind]
  link: [href: string | undefined]
  mention: [at: DOMRect]
  picture: []
  done: []
  /** What the menu of a block does, on a phone, which has no grip beside a block. */
  block: [action: 'copy' | 'up' | 'down' | 'delete']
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
/** What the phone does with the block the caret is in. Up and down leave the menu open, to go on. */
const MINE = [
  { action: 'copy', icon: 'copy', name: 'Duplicate' },
  { action: 'up', icon: 'up', name: 'Move up' },
  { action: 'down', icon: 'down', name: 'Move down' },
  { action: 'delete', icon: 'trash', name: 'Delete' },
] as const
/** The link's address as the card shows it: without the scheme, which the Open key makes plain anyway. */
const shown = computed(() => (props.state.href ?? '').replace(/^(https?:\/\/|mailto:)/, '').replace(/\/$/, ''))
const showCard = computed(() => props.card === true && !props.phone && !linking.value)
const blockName = computed(() => BLOCKS.find(b => b.kind === props.state.block)?.name ?? 'Text')

/** Above the selection, centered on it and kept on the screen; below it when there is no room above. */
const place = computed(() => {
  if (props.phone) return above.value === undefined ? { bottom: '0px' } : { top: `${above.value}px`, bottom: 'auto' }
  const { rect } = props.state
  const room = typeof window === 'undefined' ? 1024 : window.innerWidth
  // The card of a link, and the field opened from it, hang under the caret, so the link stays in view.
  const under = props.card === true
  const wanted = under ? rect.left - 16 : rect.left + rect.width / 2 - width.value / 2
  const left = Math.max(8, Math.min(wanted, room - width.value - 8))
  const top = under || rect.top - 52 < 56 ? rect.bottom + 8 : rect.top - 52
  return { left: `${left}px`, top: `${top}px` }
})

/**
 * Where the phone row starts, from the top of the layout viewport: the bottom of the visible area, which ends at the
 * keyboard, less the row's own height. Only the visual viewport is read. `window.innerHeight` shrinks with the keyboard
 * on some phones (iOS Safari among them), so a distance measured from it put the row behind the keyboard.
 */
const above = ref<number>()
/** The menu over the phone row ends under the phone bar and scrolls: with the keyboard up it is higher than the page. */
const room = computed(() => props.phone && above.value !== undefined ? { maxHeight: `${Math.max(160, above.value - 62)}px` } : undefined)
/**
 * The keyboard is up: the visible area ends well above the bottom of the layout viewport. The row then sits on the
 * keyboard and leaves out the room it keeps for the home indicator at the foot of the screen, which iOS still reports
 * as the bottom safe area while the keyboard covers it.
 */
const overKeys = ref(false)
function measure() {
  const vv = window.visualViewport
  const keys = vv != null && document.documentElement.clientHeight - (vv.offsetTop + vv.height) > 80
  // The row's height changes with it: measure again once it is drawn so.
  if (keys !== overKeys.value) void nextTick(measure)
  overKeys.value = keys
  const height = bar.value?.offsetHeight ?? 0
  above.value = vv == null ? undefined : Math.max(0, vv.offsetTop + vv.height - height)
  if (bar.value !== undefined) width.value = bar.value.offsetWidth
}
onMounted(() => {
  measure()
  window.visualViewport?.addEventListener('resize', measure)
  window.visualViewport?.addEventListener('scroll', measure)
})
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', measure)
  window.visualViewport?.removeEventListener('scroll', measure)
})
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
  <ToolbarRoot ref="root" class="format-bar" :class="{ phone, 'over-keys': phone && overKeys, 'link-card': showCard }" :style="place" :aria-label="showCard ? 'Link' : 'Formatting'">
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
      <button v-if="phone && has('link')" type="button" class="format-key" @click="linking = false; emit('link', undefined)">
        Remove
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

    <TooltipProvider v-else-if="!phone" :delay-duration="400" :skip-delay-duration="200">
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

    <template v-else>
      <button type="button" class="format-key" aria-label="Text style" :aria-expanded="menu" aria-haspopup="menu" @mousedown.prevent @click="menu = !menu">Aa</button>
      <button type="button" class="format-key bold" aria-label="Bold" :aria-pressed="has('strong')" @mousedown.prevent @click="emit('format', 'strong')">B</button>
      <button type="button" class="format-key italic" aria-label="Italic" :aria-pressed="has('emphasis')" @mousedown.prevent @click="emit('format', 'emphasis')">I</button>
      <button type="button" class="format-key strike" aria-label="Strikethrough" :aria-pressed="has('strike')" @mousedown.prevent @click="emit('format', 'strike')">S</button>
      <button type="button" class="format-key" aria-label="List" :aria-pressed="state.block === 'bullet'" @mousedown.prevent @click="emit('format', 'bullet')">•</button>
      <button type="button" class="format-key" aria-label="Checklist" :aria-pressed="state.block === 'todo'" @mousedown.prevent @click="emit('format', 'todo')"><span class="box" aria-hidden="true" /></button>
      <button type="button" class="format-key mention-key" aria-label="Mention a person" @mousedown.prevent @click="mention">@</button>
      <button type="button" class="format-key" aria-label="Picture" @mousedown.prevent @click="emit('picture')"><span class="pic" aria-hidden="true" /></button>
      <button type="button" class="format-key" aria-label="Hide the keyboard" @mousedown.prevent @click="emit('done')">⌄</button>
    </template>

    <div v-if="menu" class="text-menu-list" role="menu" aria-label="Turn into" :style="room">
      <template v-if="phone">
        <p class="format-label">
          This block
        </p>
        <div class="text-menu-marks">
          <button v-for="each in MINE" :key="each.action" type="button" class="format-key" :aria-label="each.name" @mousedown.prevent @click="menu = each.action === 'up' || each.action === 'down'; emit('block', each.action)"><BarIcon :name="each.icon" :size="18" /></button>
        </div>
      </template>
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
      <template v-if="phone">
        <p class="format-label">
          Style
        </p>
        <div class="text-menu-marks">
          <button type="button" class="format-key mono" aria-label="Code" :aria-pressed="has('code')" @mousedown.prevent @click="menu = false; emit('format', 'code')">&lt;/&gt;</button>
          <button type="button" class="format-key link" :aria-pressed="has('link')" @mousedown.prevent @click="openLink">Link</button>
        </div>
      </template>
    </div>
  </ToolbarRoot>
</template>
