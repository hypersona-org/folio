<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SlideFrame from './SlideFrame.vue'
import type { ShownMedia } from './render'

// Presenting: the deck full screen, one slide at a time. Arrow keys, Page Up and Down, space and a click move; Escape
// ends. On a touch screen a tap on the left third goes back, a tap elsewhere goes on, a swipe moves either way, and
// buttons in the corner end and move: a phone has no Escape key, and Safari on iPhone shows no element full screen.
// With a mouse nothing changes: a click goes on.
// Suggestions are not shown: the audience sees the deck as stored.
const props = defineProps<{ css: string, slides: readonly string[], media: ReadonlyMap<string, ShownMedia>, start: number }>()
const emit = defineEmits<{ close: [at: number] }>()

const at = ref(Math.min(Math.max(props.start, 0), Math.max(props.slides.length - 1, 0)))
const stage = ref<HTMLElement>()
const label = computed(() => `Slide ${at.value + 1} of ${props.slides.length}`)

function go(step: number) {
  at.value = Math.min(Math.max(at.value + step, 0), props.slides.length - 1)
}

function onKey(event: KeyboardEvent) {
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(event.key)) {
    event.preventDefault()
    go(1)
  }
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(event.key)) {
    event.preventDefault()
    go(-1)
  }
  else if (event.key === 'Home') {
    at.value = 0
  }
  else if (event.key === 'End') {
    at.value = props.slides.length - 1
  }
  else if (event.key === 'Escape') {
    close()
  }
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

function onFullscreen() {
  if (document.fullscreenElement === null) emit('close', at.value)
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  stage.value?.focus()
  // Full screen when the browser allows it; the overlay covers the window either way.
  stage.value?.requestFullscreen?.().then(() => document.addEventListener('fullscreenchange', onFullscreen)).catch(() => undefined)
})

onBeforeUnmount(() => {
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
    tabindex="-1"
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
    <div class="controls" @click.stop>
      <button type="button" class="control" aria-label="Previous slide" :disabled="at === 0" @click="go(-1)">
        ‹
      </button>
      <p class="count">
        {{ at + 1 }} / {{ slides.length }}
      </p>
      <button type="button" class="control" aria-label="Next slide" :disabled="at >= slides.length - 1" @click="go(1)">
        ›
      </button>
      <button type="button" class="control end" @click="close">
        End
      </button>
    </div>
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
  bottom: 12px;
  right: 16px;
  margin: 0;
  font: 500 12px/15px var(--folio-sans);
  color: rgba(255, 255, 255, 0.5);
}

/* The buttons are for a touch screen only; with a mouse and keys the page looks as it did. */
.controls {
  position: absolute;
  right: 12px;
  bottom: calc(12px + env(safe-area-inset-bottom));
  display: none;
  align-items: center;
  gap: 4px;
  cursor: default;
}

.control {
  min-width: 44px;
  height: 44px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font: 500 16px/1 var(--folio-sans);
  cursor: pointer;
}

.control.end {
  font-size: 13px;
}

.control:disabled {
  opacity: 0.35;
  cursor: default;
}

.count {
  margin: 0 6px;
  font: 500 12px/15px var(--folio-sans);
  color: rgba(255, 255, 255, 0.7);
  font-variant-numeric: tabular-nums;
}

/* A touch screen gets buttons a finger can hit, and no talk of keys it does not have. */
@media (hover: none) {
  .controls {
    display: flex;
  }

  .where {
    display: none;
  }
}

/* A phone on its side: the slide fills the height, and the controls stand in the dark band beside it (v53, 463:9200). */
@media (hover: none) and (orientation: landscape) {
  .controls {
    top: 50%;
    right: calc(8px + env(safe-area-inset-right));
    bottom: auto;
    flex-direction: column;
    gap: 8px;
    transform: translateY(-50%);
  }
}
</style>
