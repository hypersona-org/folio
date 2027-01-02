<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SlideFrame from './SlideFrame.vue'
import type { ShownMedia, TrackedMark } from './render'
import type { Words } from './words'
import { followed } from './follow'
import { dropWords, listed, marked, nextItem, setWords, wordsAt } from './words'

/**
 * The open slide, to type on (round v326, screen 5.2). The slide itself is drawn in a frame that runs no script, so the
 * words are typed in a field of this page that lies exactly over them, in the same letters; the frame keeps the room
 * for them. On a phone it is the same (round v336): the bar above the keyboard has the keys, and there is an Undo.
 */
const props = defineProps<{
  css: string
  slide: string | undefined
  media: ReadonlyMap<string, ShownMedia>
  marks?: readonly TrackedMark[]
  label: string
  /** The deck this slide was drawn from. */
  markdown: string
  /** The slide shows a suggestion: its words are not those of the deck, so typing waits. */
  waiting?: boolean
  phone?: boolean
}>()
const emit = defineEmits<{ write: [markdown: string], waiting: [] }>()

interface Box { left: number, top: number, width: number, height: number }

const root = ref<HTMLElement>()
const pressed = ref<HTMLButtonElement>()
const frame = ref<InstanceType<typeof SlideFrame>>()
const field = ref<HTMLTextAreaElement>()
/** The words being typed. */
const open = ref<Words>()
const value = ref('')
const over = ref<Box>()
/** The words themselves, for the frame that a phone draws around them. */
const around = ref<Box>()
const letters = ref<Record<string, string>>({})
/** Safari on iPhone zooms in on a field with letters under 16 px. There it has letters of 16 px and is drawn smaller. */
const LEAST = 16
const shrunk = ref(1)
/** What is under the pointer and can be typed on. */
const near = ref<Box>()
/** The deck as this field wrote it last. A deck that says something else was changed elsewhere. */
let mine: string | undefined

/** What the deck and the field held before each change on a phone, which has no keys for an undo of its own. */
const past = ref<{ markdown: string, words: Words }[]>([])
let typedAt = 0
/** Words typed in one go are one step back. */
function keep(apart = false) {
  const words = open.value
  if (props.phone !== true || words === undefined) return
  const now = Date.now()
  if (apart || past.value.length === 0 || now - typedAt > 800) past.value.push({ markdown: props.markdown, words })
  typedAt = apart ? 0 : now
}

const HINTS = { heading: 'Title', item: 'A point', text: 'One line that explains it' } as const
const hint = computed(() => open.value === undefined ? '' : HINTS[open.value.kind])

const blocks = () => [...frame.value?.doc()?.querySelectorAll<HTMLElement>('[data-lines]') ?? []]
const wordsOf = (el: HTMLElement | undefined) => el === undefined ? undefined : wordsAt(props.markdown, el.dataset.lines, el.localName)
const blockOf = (words: Words) => blocks().find(el => el.dataset.lines?.startsWith(`${words.from}-`) === true)

/** The block of words at a point of the window. The frame takes no clicks, so its own document is asked. */
function blockAt(x: number, y: number): HTMLElement | undefined {
  const doc = frame.value?.doc()
  const at = frame.value?.box()
  if (doc === undefined || at === undefined) return undefined
  const hit = doc.elementFromPoint(x - at.left, y - at.top)?.closest<HTMLElement>('[data-lines]') ?? undefined
  return wordsOf(hit) === undefined ? undefined : hit
}

/** How many characters into the block a point is, when the words are drawn as they are written. */
function caretAt(el: HTMLElement, x: number, y: number, text: string): number {
  const doc = el.ownerDocument
  const at = frame.value!.box()!
  const range = doc.caretRangeFromPoint?.(x - at.left, y - at.top) ?? undefined
  if (range === undefined || range === null || !el.contains(range.startContainer)) return text.length
  const before = doc.createRange()
  before.selectNodeContents(el)
  before.setEnd(range.startContainer, range.startOffset)
  const n = before.toString().length
  return el.textContent.startsWith(text) ? Math.min(n, text.length) : text.length
}

function boxOf(el: HTMLElement): { box: Box, scale: number } {
  const r = el.getBoundingClientRect()
  return { box: { left: r.left, top: r.top, width: r.width, height: r.height }, scale: el.offsetWidth === 0 ? 1 : r.width / el.offsetWidth }
}

/** The block's own words, without the points under it, kept in one element so they can be measured and hidden. */
function ownWords(el: HTMLElement): HTMLElement {
  const known = el.querySelector<HTMLElement>(':scope > [data-typed]')
  if (known !== null) return known
  const span = el.ownerDocument.createElement('span')
  span.dataset.typed = ''
  const inner = [...el.childNodes]
  const under = inner.findIndex(node => /^(?:ul|ol)$/i.test(node.nodeName))
  span.append(...(under === -1 ? inner : inner.slice(0, under)))
  el.prepend(span)
  return span
}

/** Words that are not there yet: a grey hint in their place, on this screen only. */
function sayHints() {
  for (const el of blocks()) {
    if (el.textContent.trim() !== '') continue
    const words = wordsOf(el)
    if (words === undefined) continue
    const own = ownWords(el)
    own.textContent = HINTS[words.kind]
    own.style.opacity = '0.4'
  }
}

const px = (length: string) => Number.parseFloat(length) || 0

/** Lays the field over the words it changes. */
function place() {
  const words = open.value
  if (words === undefined) return
  const el = blockOf(words)
  const view = el?.ownerDocument.defaultView
  if (el === undefined || !view) return
  const own = ownWords(el)
  if (value.value.trim() === '') own.textContent = hint.value
  own.style.visibility = 'hidden'
  const { box, scale } = boxOf(el)
  const style = view.getComputedStyle(el)
  const left = (px(style.paddingLeft) + px(style.borderLeftWidth)) * scale
  const right = (px(style.paddingRight) + px(style.borderRightWidth)) * scale
  const top = (px(style.paddingTop) + px(style.borderTopWidth)) * scale
  const said = own.getBoundingClientRect()
  over.value = { left: box.left + left, top: box.top + top, width: box.width - left - right, height: said.height }
  around.value = { left: said.left, top: said.top, width: said.width, height: said.height }
  const size = px(style.fontSize) * scale
  const larger = props.phone === true && size > 0 && size < LEAST ? LEAST / size : 1
  shrunk.value = 1 / larger
  const scaled = (length: string) => /^-?[\d.]+px$/.test(length) ? `${px(length) * scale * larger}px` : length
  letters.value = {
    'font-family': style.fontFamily,
    'font-size': scaled(style.fontSize),
    'font-weight': style.fontWeight,
    'font-style': style.fontStyle,
    'line-height': scaled(style.lineHeight),
    'letter-spacing': scaled(style.letterSpacing),
    'text-align': style.textAlign,
    'text-transform': style.textTransform,
    'color': style.color,
    'caret-color': style.color,
  }
  void nextTick(grow)
}

/** The field is as high as its words. */
function grow() {
  const el = field.value
  if (el === undefined) return
  el.style.height = '0'
  el.style.height = `${el.scrollHeight}px`
}

function drawn() {
  near.value = undefined
  if (props.waiting !== true) sayHints()
  place()
}

async function start(words: Words, caret: number | 'all') {
  // The deck was changed by something else since: the way back no longer fits it.
  if (mine !== props.markdown) past.value = []
  open.value = words
  value.value = words.text
  mine = props.markdown
  near.value = undefined
  place()
  await nextTick()
  const el = field.value
  if (el === undefined) return
  el.focus({ preventScroll: true })
  if (caret === 'all') el.select()
  else el.setSelectionRange(caret, caret)
  grow()
}

function write(markdown: string) {
  mine = markdown
  emit('write', markdown)
}

function onInput() {
  keep()
  store()
}

/** Writes what is in the field into the deck. */
function store() {
  grow()
  const words = open.value
  if (words === undefined) return
  // Words that are all gone stay on the slide's file until the person is done: they may be typing others.
  if (value.value.trim() === '') {
    place()
    return
  }
  const next = setWords(props.markdown, words, value.value)
  open.value = next.words
  write(next.markdown)
}

/** Ends the typing. A title may stay empty and shows its hint; a point or a paragraph without words goes. */
function finish() {
  const words = open.value
  if (words === undefined) return
  open.value = undefined
  over.value = undefined
  const empty = value.value.trim() === ''
  if (!empty || (words.kind === 'heading' && words.text === '')) {
    frame.value?.draw()
    return
  }
  const markdown = words.kind === 'heading' ? setWords(props.markdown, words, '').markdown : dropWords(props.markdown, words)
  if (markdown === props.markdown) frame.value?.draw()
  else write(markdown)
}

function click(event: MouseEvent) {
  if (props.waiting === true) {
    emit('waiting')
    return
  }
  // Enter and Space press the button without a place.
  if (event.detail === 0) {
    void type()
    return
  }
  const el = blockAt(event.clientX, event.clientY)
  const words = wordsOf(el)
  if (el === undefined || words === undefined) {
    finish()
    return
  }
  const caret = caretAt(el, event.clientX, event.clientY, words.text)
  if (open.value !== undefined) finish()
  void start(words, caret)
}

function move(event: PointerEvent) {
  if (event.pointerType === 'touch' || open.value !== undefined || props.waiting === true) return
  const el = blockAt(event.clientX, event.clientY)
  near.value = el === undefined ? undefined : boxOf(el).box
}

/** Goes to the next or the previous words of the slide. Says whether there were any. */
async function step(by: 1 | -1): Promise<boolean> {
  const from = open.value?.from ?? -1
  finish()
  // The slide is drawn again first, when words that were empty went.
  await nextTick()
  const all = blocks().map(wordsOf).filter(words => words !== undefined)
  const next = by === 1 ? all.find(words => words.from > from) : all.filter(words => words.from < from).at(-1)
  if (next === undefined) return false
  await start(next, 'all')
  return true
}

async function newPoint() {
  const words = open.value
  const el = field.value
  if (words === undefined || el === undefined) return
  if (value.value.trim() === '') {
    finish()
    return
  }
  keep(true)
  const before = value.value.slice(0, el.selectionStart).trimEnd()
  const after = value.value.slice(el.selectionEnd).trimStart()
  // At the very start of a point the new one comes before it: the words move on and an empty point stays.
  const here = setWords(props.markdown, words, before)
  const next = nextItem(here.markdown, here.words, after)
  write(next.markdown)
  await nextTick()
  await start(next.words, 0)
}

function mark(sign: '**' | '*') {
  const el = field.value
  if (el === undefined) return
  keep(true)
  const next = marked(value.value, el.selectionStart, el.selectionEnd, sign)
  // Put in by the field itself, so that its own undo knows of it.
  el.setRangeText(next.text, 0, el.value.length)
  el.setSelectionRange(next.from, next.to)
  value.value = el.value
  store()
}

/** Whether the words being typed are a point or can become one. */
const listable = computed(() => open.value !== undefined && open.value.kind !== 'heading' && value.value.trim() !== '')

/** Makes a point of the paragraph, or a paragraph of the point. */
function list() {
  const words = open.value
  const next = words === undefined || !listable.value ? undefined : listed(props.markdown, words)
  if (next === undefined) return
  keep(true)
  open.value = next.words
  write(next.markdown)
}

/** Takes back the last change, and goes to the words it was made in. */
async function undo() {
  const last = past.value.pop()
  if (last === undefined) return
  typedAt = 0
  const [was, now] = [last.words.text, value.value]
  const here = last.words.from === open.value?.from
  open.value = last.words
  value.value = was
  write(last.markdown)
  await nextTick()
  // The caret goes to where the two differ: after what they start with alike, before what they end with alike.
  const least = here ? Math.min(was.length, now.length) : 0
  let alike = 0
  while (alike < least && was[alike] === now[alike]) alike++
  let same = 0
  while (same < least - alike && was.at(-1 - same) === now.at(-1 - same)) same++
  await start(last.words, was.length - same)
}

async function key(event: KeyboardEvent) {
  const words = open.value
  if (words === undefined || event.isComposing) return
  const command = (event.metaKey || event.ctrlKey) && !event.altKey
  if (event.key === 'Escape') {
    event.preventDefault()
    finish()
    pressed.value?.focus()
  }
  else if (event.key === 'Tab') {
    event.preventDefault()
    if (!await step(event.shiftKey ? -1 : 1)) pressed.value?.focus()
  }
  else if (event.key === 'Enter' && !event.shiftKey && words.kind !== 'text') {
    event.preventDefault()
    if (words.kind === 'item') await newPoint()
    else if (!await step(1)) pressed.value?.focus()
  }
  else if (event.key === 'Backspace' && value.value === '' && words.kind === 'item') {
    event.preventDefault()
    await step(-1)
    field.value?.setSelectionRange(value.value.length, value.value.length)
  }
  else if (command && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    mark('**')
  }
  else if (command && event.key.toLowerCase() === 'i') {
    event.preventDefault()
    mark('*')
  }
}

/** Opens the first words of the slide, all of them picked, as on a new slide. */
async function type() {
  await nextTick()
  const first = blocks().map(wordsOf).filter(words => words !== undefined)
  // The title, before the small line that may stand over it.
  const title = first.find(words => words.kind === 'heading' && !words.lead.startsWith('######')) ?? first[0]
  if (title !== undefined && props.waiting !== true) await start(title, 'all')
}

/** Closes the field and leaves the deck as it is. */
function leave() {
  open.value = undefined
  over.value = undefined
}

watch(() => [props.markdown, props.phone, props.label] as const, async ([now, phone, label], [, wasPhone, wasLabel]) => {
  const words = open.value
  if (words === undefined) return
  // What is typed here comes back as the deck. Another slide, or another screen, ends the typing.
  if (now === mine) {
    if (phone !== wasPhone || label !== wasLabel) finish()
    return
  }
  past.value = []
  const [before, after] = [(mine ?? '').split('\n'), now.split('\n')]
  const from = followed(before, after, words.from)
  const end = followed(before, after, words.to - 1)
  // The change is in these very words, or another deck shows: the field would write over it.
  if (phone !== wasPhone || from === undefined || end !== from + words.to - 1 - words.from) return leave()
  // The deck was changed elsewhere in another place, such as by an assistant at work on the next slide: the person
  // types on, also when their slide has another number now.
  open.value = { ...words, from, to: end + 1 }
  mine = now
  await nextTick()
  if (open.value !== undefined && blockOf(open.value) === undefined) leave()
})

// The way back is for the slide it was made on: on another one it would change words that the person does not see.
watch(() => props.label, () => { past.value = [] }, { flush: 'sync' })

let resized: ResizeObserver | undefined
onMounted(() => {
  if (typeof ResizeObserver !== 'function') return
  resized = new ResizeObserver(place)
  if (root.value !== undefined) resized.observe(root.value)
})
onBeforeUnmount(() => {
  resized?.disconnect()
  // A field that goes with its deck loses the focus, and must not write into the deck that is open by then.
  leave()
})

const at = (box: Box) => ({ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` })

/** What is being typed on, for the bar above the keyboard. Nothing while no field is open. */
const typing = computed(() => open.value === undefined ? undefined : { kind: open.value.kind, list: listable.value, undo: past.value.length > 0 })
/** Where the words end on the screen. */
const bottom = () => field.value?.getBoundingClientRect().bottom

defineExpose({ type, finish, mark, list, undo, typing, bottom })
</script>

<template>
  <div class="stage-slide">
    <div
      ref="root"
      class="stage-box"
    >
      <SlideFrame ref="frame" :css="css" :slide="slide" :media="media" :marks="marks ?? []" :label="label" @drawn="drawn" />
      <button
        ref="pressed"
        type="button"
        class="stage-press"
        :class="{ typable: near !== undefined }"
        :aria-label="`${label}. Press Enter to type on it.`"
        @click="click"
        @pointermove="move"
        @pointerleave="near = undefined"
      />
      <span v-if="near" class="stage-near" :style="at(near)" />
      <span v-if="open && around && phone" class="stage-near on" :class="{ close: shrunk < 0.7 }" :style="at(around)" />
      <textarea
        v-if="open && over"
        ref="field"
        v-model="value"
        class="stage-field"
        :class="{ framed: !phone }"
        rows="1"
        :style="{ ...letters, left: `${over.left}px`, top: `${over.top}px`, width: `${(over.width + 2) / shrunk}px`, transform: shrunk === 1 ? undefined : `scale(${shrunk})` }"
        :aria-label="hint"
        :placeholder="hint"
        @input="onInput"
        @keydown="key"
        @blur="finish"
      />
    </div>
  </div>
</template>

<style scoped>
.stage-box {
  position: relative;
}

/* Over the whole slide, for the mouse and the keyboard. The field lies on top of it. */
.stage-press {
  position: absolute;
  inset: 0;
  border-radius: 14px;
  outline: 0;
  cursor: default;
}

.stage-press:focus-visible {
  box-shadow: 0 0 0 3px var(--f2-agent);
}

.stage-box > :deep(.slide-frame) {
  border-radius: 14px;
}

.stage-press.typable {
  cursor: text;
}

.stage-near {
  position: absolute;
  border-radius: 6px;
  outline: 6px solid rgb(127 127 127 / 14%);
  background: rgb(127 127 127 / 14%);
  pointer-events: none;
}

.stage-near.on {
  outline: 1.5px solid var(--f2-agent);
  outline-offset: 6px;
  background: none;
}

/* Small words stand close to the sign of their point and to the next line. */
.stage-near.on.close {
  border-radius: 3px;
  outline-offset: 2px;
}

.stage-field {
  position: absolute;
  display: block;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 3px;
  outline: 0;
  background: none;
  resize: none;
  transform-origin: 0 0;
}

.stage-field.framed {
  outline: 2px solid var(--f2-agent);
  outline-offset: 5px;
}

.stage-field::placeholder {
  color: inherit;
  opacity: 0.4;
}
</style>
