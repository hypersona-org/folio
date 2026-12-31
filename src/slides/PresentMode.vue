<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from '@/components/Icon.vue'
import { slideFor, within } from './moves'
import SlideFrame from './SlideFrame.vue'
import type { ShownMedia } from './render'

// Presenting: the deck full screen, one slide at a time. Arrow keys, Page Up and Down, space and a click move; Escape
// ends. On a touch screen a tap on the left third goes back, a tap elsewhere goes on, a swipe moves either way, and
// the bar at the bottom ends and moves: a phone has no Escape key, and Safari on iPhone shows no element full screen.
// With a mouse a click goes on. The bar (round v326, screen 5.3) also opens the notes, puts the slides in a second window,
// and makes the screen black. It goes when nothing moves. A number and Enter goes to that slide.
// Suggestions are not shown: the audience sees the deck as stored.
const props = defineProps<{ css: string, slides: readonly string[], media: ReadonlyMap<string, ShownMedia>, start: number, phone?: boolean }>()
const emit = defineEmits<{ close: [at: number], notes: [at: number, second: boolean] }>()

const at = ref(within(props.start, props.slides.length))
const stage = ref<HTMLElement>()
const label = computed(() => `Slide ${at.value + 1} of ${props.slides.length}`)

const black = ref(false)
/** The digits typed so far, on the way to a slide's number. */
const typed = ref('')

/** Nothing moved for a while: the bar goes. */
const still = ref(false)
let quiet: ReturnType<typeof setTimeout> | undefined
function stir() {
  still.value = false
  clearTimeout(quiet)
  quiet = setTimeout(() => { still.value = true }, 2600)
}

function go(step: number) {
  // The first press brings the slide back that was there.
  if (black.value) {
    black.value = false
    return
  }
  at.value = within(at.value + step, props.slides.length)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    close()
    return
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (/^\d$/.test(event.key)) {
    typed.value += event.key
    stir()
    return
  }
  const number = Number(typed.value)
  typed.value = ''
  if (event.key === 'Enter' && number > 0) {
    event.preventDefault()
    black.value = false
    at.value = within(number - 1, props.slides.length)
    return
  }
  // Space and Enter press the button that Tab went to.
  if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLButtonElement) return
  if (event.key === 'b' || event.key === '.') {
    black.value = !black.value
    return
  }
  if (event.key === 'f') {
    full()
    return
  }
  if (event.key === 's') {
    emit('notes', at.value, false)
    return
  }
  const to = slideFor(event.key, at.value, props.slides.length)
  if (to === undefined) return
  event.preventDefault()
  black.value = false
  at.value = to
}

function close() {
  // Safari on iPhone has no element full screen, so neither the element nor the call need be there.
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined)
  emit('close', at.value)
}

/** True for a finger: a touch screen without hover, or a click the browser says came from a touch. */
function touched(event: MouseEvent): boolean {
  if ((event as PointerEvent).pointerType === 'touch') return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches
}

/** A tap on the left third goes back, anywhere else goes on. A mouse click always goes on. */
function onTap(event: MouseEvent) {
  const width = stage.value?.clientWidth ?? window.innerWidth
  go(touched(event) && event.clientX < width / 3 ? -1 : 1)
}

let touchStart: { x: number, y: number } | undefined
let swiped = false

function onTouchStart(event: TouchEvent) {
  const touch = event.touches[0]
  touchStart = touch === undefined ? undefined : { x: touch.clientX, y: touch.clientY }
  swiped = false
}

/** A swipe of 40 px or more, mostly sideways, moves one slide: left goes on, right goes back. */
function onTouchEnd(event: TouchEvent) {
  const touch = event.changedTouches[0]
  if (touchStart === undefined || touch === undefined) return
  const dx = touch.clientX - touchStart.x
  const dy = touch.clientY - touchStart.y
  touchStart = undefined
  if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return
  swiped = true
  go(dx < 0 ? 1 : -1)
}

function onClick(event: MouseEvent) {
  // The click a browser sends after a swipe would move a second time.
  if (swiped) {
    swiped = false
    return
  }
  onTap(event)
}

/** The person left the full screen with the bar, and goes on in the window. */
let windowed = false
const canFill = typeof document.documentElement.requestFullscreen === 'function'
function full() {
  if (document.fullscreenElement) {
    windowed = true
    document.exitFullscreen().catch(() => undefined)
  }
  else fill()
}

function fill() {
  windowed = false
  stage.value?.requestFullscreen?.().catch(() => undefined)
}

function onFullscreen() {
  // Escape leaves the full screen and ends the talk with it.
  if (document.fullscreenElement === null && !windowed) emit('close', at.value)
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  stage.value?.focus()
  stir()
  // Full screen when the browser allows it; the overlay covers the window either way.
  document.addEventListener('fullscreenchange', onFullscreen)
  fill()
})

onBeforeUnmount(() => {
  clearTimeout(quiet)
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('fullscreenchange', onFullscreen)
})
</script>

<template>
  <div
    ref="stage"
    class="present"
    role="dialog"
    aria-modal="true"
    :aria-label="label"
    :class="{ still }"
    tabindex="-1"
    @pointermove="stir"
    @pointerdown="stir"
    @click="onClick"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
  >
    <div class="slide">
      <SlideFrame :css="css" :slide="slides[at]" :media="media" :label="label" />
    </div>
    <p class="where" aria-live="polite">
      {{ label }} · Esc to end
    </p>
    <div v-if="black" class="black" />
    <div class="controls" role="toolbar" aria-label="Presenting" @click.stop>
      <button type="button" class="control" aria-label="Previous slide" :disabled="at === 0" @click="go(-1)">
        <Icon name="chevron-right" class="back" />
      </button>
      <p class="count">
        {{ typed || at + 1 }} / {{ slides.length }}
      </p>
      <button type="button" class="control" aria-label="Next slide" :disabled="at >= slides.length - 1" @click="go(1)">
        <Icon name="chevron-right" />
      </button>
      <button type="button" class="control worded" title="S" @click="emit('notes', at, false)">
        <Icon name="note" />Notes
      </button>
      <button v-if="!phone" type="button" class="control worded" @click="emit('notes', at, true)">
        <Icon name="window" />Second window
      </button>
      <button type="button" class="control" aria-label="Black screen" title="B" :aria-pressed="black" @click="black = !black">
        <Icon name="black" :size="16" />
      </button>
      <button v-if="canFill && !phone" type="button" class="control" aria-label="Full screen" title="F" @click="full">
        <Icon name="full" />
      </button>
      <button type="button" class="control" aria-label="End" title="Escape" @click="close">
        <Icon name="close" />
      </button>
    </div>
    <i class="progress" :style="{ width: `${(at + 1) / slides.length * 100}%` }" />
  </div>
</template>

<style scoped>
.present {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #000;
  outline: none;
  cursor: pointer;
}

.slide {
  width: min(100vw, calc(100vh * 16 / 9));
  width: min(100vw, calc(100dvh * 16 / 9));
}

.where {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: 0;
  overflow: hidden;
  clip-path: inset(50%);
}

.black {
  position: absolute;
  inset: 0;
  background: #000;
}

.controls {
  position: absolute;
  bottom: calc(18px + env(safe-area-inset-bottom));
  left: 50%;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 6px;
  border-radius: 13px;
  background: #26241fee;
  transform: translateX(-50%);
  transition: opacity 0.25s;
  cursor: default;
}

.still {
  cursor: none;
}

/* Not while a button in it has the focus. */
.still .controls:not(:focus-within) {
  opacity: 0;
  pointer-events: none;
}

.control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 38px;
  height: 38px;
  padding: 0 9px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: #fff;
  font: 500 14px/20px var(--f2-ui);
  white-space: nowrap;
  cursor: pointer;
}

.control:hover:not(:disabled),
.control[aria-pressed='true'] {
  background: rgb(255 255 255 / 14%);
}

.control:focus-visible {
  outline: 2px solid #a9a1f7;
}

.control:disabled {
  opacity: 0.35;
  cursor: default;
}

.back {
  transform: scaleX(-1);
}

.count {
  min-width: 48px;
  margin: 0;
  color: rgb(255 255 255 / 80%);
  font: 500 14px/20px var(--f2-ui);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.progress {
  position: absolute;
  bottom: 0;
  left: 0;
  height: 3px;
  background: #f0b64f;
  transition: width 0.25s;
}

/* A phone gets buttons a finger can hit, and no talk of keys it does not have. */
@media (hover: none) {
  .control {
    min-width: 44px;
    height: 44px;
  }
}
</style>
