<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useEventListener, useIntervalFn, useWakeLock } from '@vueuse/core'
import { FocusScope } from 'reka-ui'
import type { Audience } from './audience'
import { openAudience } from './audience'
import { slideFor, within } from './moves'
import SlideFrame from './SlideFrame.vue'
import type { ShownMedia } from './render'
import type { Slide } from './deck'

// The presenter view of Figma v290 (THU-717): this slide, the next one, the notes and a timer in Folio's own window,
// while the slides stand in a second window for the big screen. On a phone there is no second window: the view is
// `alone` and steers no other screen. Suggestions are not shown: the audience sees the deck as stored.
const props = defineProps<{
  css: string
  /** The slides as Marp drew them, in the order of `slides`. */
  drawn: readonly string[]
  slides: readonly Slide[]
  title: string
  media: ReadonlyMap<string, ShownMedia>
  start: number
  /** The window the click on "Presenter view" opened. Undefined when the browser blocked it, and on a phone. */
  audience?: Audience
  alone?: boolean
  /** Alone, and the person can still open the window for the big screen: not on a phone. */
  secondWindow?: boolean
}>()
const emit = defineEmits<{ close: [at: number], slides: [at: number] }>()

const root = ref<HTMLElement>()
const wanted = ref(props.start)
// The deck can get shorter while it is shown: an agent may write to it.
const at = computed(() => within(wanted.value, props.slides.length))
const next = computed(() => props.slides[at.value + 1])
const notes = computed(() => (props.slides[at.value]?.notes ?? '').split(/\n\s*\n/).filter(part => part.trim() !== ''))

// The audience window
const audience = shallowRef(props.audience)

function onAudienceKey(event: KeyboardEvent) {
  move(event)
}
watch(audience, (now, before) => {
  before?.window.removeEventListener('keydown', onAudienceKey)
  now?.window.addEventListener('keydown', onAudienceKey)
}, { immediate: true })
watch(at, () => audience.value?.settle())

// A window tells nobody reliably that it was closed, so look.
useIntervalFn(() => {
  if (audience.value?.gone() !== true) return
  audience.value.close()
  audience.value = undefined
}, 500)
useEventListener(window, 'pagehide', () => audience.value?.close())

/** A second window was asked for, so the view says how it is. */
const asked = ref(!props.alone)

function openAgain() {
  asked.value = true
  audience.value = openAudience(props.title)
}

// Moving
function move(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const to = slideFor(event.key, at.value, props.slides.length)
  if (to === undefined) return
  event.preventDefault()
  wanted.value = to
}

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    emit('close', at.value)
    return
  }
  // Space and Enter press the button that Tab went to.
  if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLButtonElement) return
  move(event)
})

/** A button pressed with the mouse does not take the focus, so space still goes to the next slide after it. */
function keepFocus(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('button') !== null) event.preventDefault()
}

// Time: what ran before the last pause, and since when it runs again.
const before = ref(0)
const since = ref<number | undefined>(Date.now())
const now = ref(Date.now())
useIntervalFn(() => { now.value = Date.now() }, 250)
const clock = computed(() => {
  const seconds = Math.floor((before.value + (since.value === undefined ? 0 : Math.max(now.value - since.value, 0))) / 1000)
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600))
  return parts.map(part => String(part).padStart(2, '0')).join(':')
})

function pauseOrGoOn() {
  if (since.value === undefined) {
    since.value = now.value = Date.now()
    return
  }
  before.value += Date.now() - since.value
  since.value = undefined
}

function restart() {
  before.value = 0
  if (since.value !== undefined) since.value = now.value = Date.now()
}

// The size of the notes, as a part of the drawn size
const SIZES = [0.8, 1, 1.25, 1.5, 1.8]
const size = ref(1)

defineExpose({ focus: () => root.value?.focus() })

// A screen that turns itself off takes the notes with it.
const wake = useWakeLock()
onMounted(() => {
  root.value?.focus()
  wake.request('screen').catch(() => undefined)
})
onBeforeUnmount(() => {
  wake.release().catch(() => undefined)
  audience.value?.window.removeEventListener('keydown', onAudienceKey)
  audience.value?.close()
})
</script>

<template>
  <FocusScope as-child trapped loop @mount-auto-focus.prevent>
    <div ref="root" class="presenter" :class="{ alone }" role="dialog" aria-modal="true" aria-label="Presenter view" tabindex="-1" @mousedown="keepFocus">
      <header class="top">
        <p class="title">
          {{ title }}
        </p>
        <p v-if="asked" class="audience" :class="{ closed: audience === undefined }" role="status">
          <span class="light" />
          <template v-if="audience === undefined">
            The audience window is closed
            <button type="button" class="again" @click="openAgain">
              Open it again
            </button>
          </template>
          <template v-else>
            Audience window open
          </template>
        </p>
        <button v-if="!asked && secondWindow" type="button" class="button" @click="openAgain">
          Second window
        </button>
        <button v-if="!asked" type="button" class="button" @click="emit('slides', at)">
          Slides
        </button>
        <button type="button" class="button" @click="emit('close', at)">
          End
        </button>
      </header>

      <section class="now" aria-label="This slide">
        <SlideFrame :css="css" :slide="drawn[at]" :media="media" :label="`Slide ${at + 1}`" />
      </section>

      <section class="notes" aria-label="Notes">
        <header>
          <h2>Notes</h2>
          <button type="button" class="size less" aria-label="Smaller notes" :disabled="size === 0" @click="size--">
            A
          </button>
          <button type="button" class="size" aria-label="Larger notes" :disabled="size === SIZES.length - 1" @click="size++">
            A
          </button>
        </header>
        <!-- A new slide starts at the top of its notes. -->
        <div v-if="notes.length > 0" :key="at" class="words" :style="{ '--notes': SIZES[size] }">
          <p v-for="(part, i) in notes" :key="i">
            {{ part }}
          </p>
        </div>
        <p v-else class="none">
          No notes on this slide
        </p>
      </section>

      <section class="time" aria-label="Time">
        <p class="clock" role="timer">
          {{ clock }}
        </p>
        <div v-if="!alone || secondWindow" class="timer">
          <button type="button" class="button" @click="pauseOrGoOn">
            {{ since === undefined ? 'Go on' : 'Pause' }}
          </button>
          <button type="button" class="button" @click="restart">
            Restart
          </button>
        </div>
      </section>

      <section class="next" aria-label="Next">
        <h2>Next</h2>
        <div v-if="next" class="next-slide">
          <SlideFrame :css="css" :slide="drawn[at + 1]" :media="media" label="Next slide" />
        </div>
        <div v-else class="next-slide over">
          End of the deck
        </div>
        <p v-if="next" class="next-title">
          {{ next.title }}
        </p>
      </section>

      <nav class="moves" aria-label="Slides">
        <button type="button" class="go" aria-label="Previous slide" :disabled="at === 0" @click="wanted = at - 1">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 18L9 12L15 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <p aria-live="polite">
          Slide {{ at + 1 }} of {{ slides.length }}
        </p>
        <button type="button" class="go on" aria-label="Next slide" :disabled="next === undefined" @click="wanted = at + 1">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 6L15 12L9 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </nav>

      <Teleport v-if="audience" :to="audience.room">
        <SlideFrame :css="css" :slide="drawn[at]" :media="media" :label="`Slide ${at + 1} of ${slides.length}`" />
      </Teleport>
    </div>
  </FocusScope>
</template>

<style scoped>
/* The slide takes the width beside a column of 420 px, or less on a low window: the notes keep room for a few lines. */
.presenter {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  grid-template:
    'top top' 72px
    'now side' auto
    'notes rest' minmax(0, 1fr)
    'notes moves' 56px / min(100vw - 540px, (100dvh - 338px) * 16 / 9) minmax(420px, 1fr);
  column-gap: 40px;
  padding: 0 40px 36px;
  background: #191918;
  color: #f3f2ef;
  font: 400 15px/22px var(--f2-ui);
  outline: none;
}

.presenter p,
.presenter h2 {
  margin: 0;
}

.presenter h2 {
  font: 500 13px/20px var(--f2-ui);
  color: #a5a39d;
}

.presenter button {
  border: 0;
  cursor: pointer;
}

.presenter button:disabled {
  opacity: 0.35;
  cursor: default;
}

.presenter button:focus-visible {
  outline: 2px solid #a9a1f7;
  outline-offset: 2px;
}

.top {
  grid-area: top;
  display: flex;
  align-items: center;
  gap: 12px;
}

.presenter .title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font: 500 15px/22px var(--f2-ui);
  color: #d6d4cf;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.audience {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #a5a39d;
}

.light {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #4fb39f;
}

.audience.closed {
  color: #f3d9ae;
}

.audience.closed .light {
  background: #eba947;
}

.again {
  height: 32px;
  margin-left: 8px;
  padding: 0 14px;
  border-radius: 8px;
  background: #f3f2ef;
  color: #191918;
  font: 600 13px/1 var(--f2-ui);
}

.button {
  height: 36px;
  padding: 0 16px;
  border-radius: 9px;
  background: #2e2e2c;
  color: #f3f2ef;
  font: 500 13px/1 var(--f2-ui);
}

.now {
  grid-area: now;
  align-self: start;
  overflow: hidden;
  border-radius: 12px;
}

.notes {
  grid-area: notes;
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding-top: 26px;
}

.notes header {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 10px;
}

.notes h2 {
  flex: 1;
}

.size {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: none;
  color: #a5a39d;
  font: 500 19px/1 var(--f2-ui);
}

.size.less {
  font-size: 13px;
}

.words {
  --notes-size: 22px;

  overflow-y: auto;
  max-width: 800px;
  font: 400 calc(var(--notes-size) * var(--notes))/1.5 var(--f2-ui);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.presenter .words p + p {
  margin-top: 14px;
}

.none {
  font: 400 22px/33px var(--f2-ui);
  color: #85837d;
}

.time {
  grid-area: side;
  align-self: start;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.clock {
  font: 500 64px/72px var(--f2-ui);
  letter-spacing: -2px;
  font-variant-numeric: tabular-nums;
}

.timer {
  display: flex;
  gap: 8px;
}

/* Reaches into the row of the notes, so on a low window it does not push them down. */
.next {
  grid-row: side / rest;
  grid-column: side;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: calc((100dvh - 330px) * 16 / 9);
  margin-top: 104px;
}

.next-slide {
  overflow: hidden;
  border-radius: 10px;
}

.over {
  display: grid;
  aspect-ratio: 16 / 9;
  place-items: center;
  border: 1px dashed #4a4945;
  color: #a5a39d;
}

.next-title {
  display: none;
}

.moves {
  grid-area: moves;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.moves p {
  font: 500 15px/22px var(--f2-ui);
  color: #d6d4cf;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.go {
  display: grid;
  width: 88px;
  height: 56px;
  place-items: center;
  border-radius: 14px;
  background: #2e2e2c;
  color: #f3f2ef;
}

.go.on {
  width: 168px;
  background: #f3f2ef;
  color: #191918;
}

@media (max-width: 899px) {
  .presenter {
    grid-template:
      'top' 72px
      'now' auto
      'next' auto
      'notes' minmax(0, 1fr)
      'moves' 56px / minmax(0, 1fr);
    padding: env(safe-area-inset-top) 16px calc(28px + env(safe-area-inset-bottom));
  }

  .title,
  .timer,
  .next h2 {
    display: none;
  }

  .top {
    justify-content: flex-end;
  }

  .button {
    height: 44px;
  }

  .time {
    grid-area: top;
    align-self: center;
    justify-self: start;
  }

  .clock {
    font: 500 34px/44px var(--f2-ui);
    letter-spacing: -1px;
  }

  .now {
    margin: 0 -16px;
    border-radius: 0;
  }

  .next {
    grid-area: next;
    flex-direction: row;
    align-items: center;
    gap: 14px;
    max-width: none;
    margin-top: 16px;
  }

  .next-slide {
    flex: none;
    width: 112px;
    border-radius: 6px;
  }

  .over {
    font-size: 11px;
    line-height: 14px;
  }

  .next-title {
    display: block;
    font: 500 15px/22px var(--f2-ui);
    color: #d6d4cf;
  }

  .next-title::before {
    display: block;
    content: 'Next';
    font: 500 13px/20px var(--f2-ui);
    color: #a5a39d;
  }

  .notes {
    padding-top: 22px;
  }

  .words {
    --notes-size: 20px;
  }

  .none {
    font-size: 20px;
    line-height: 30px;
  }

  .moves {
    gap: 12px;
  }

  .go {
    width: 80px;
  }

  .go.on {
    width: 136px;
  }
}

/* A phone on its side: the slide stands beside the next one and the notes. */
@media (max-width: 899px) and (orientation: landscape) {
  .presenter {
    grid-template:
      'top top' 56px
      'now next' auto
      'now notes' minmax(0, 1fr)
      'moves moves' 56px / min(50%, (100dvh - 128px) * 16 / 9) minmax(0, 1fr);
    column-gap: 20px;
    padding-right: calc(16px + env(safe-area-inset-right));
    padding-bottom: calc(12px + env(safe-area-inset-bottom));
    padding-left: calc(16px + env(safe-area-inset-left));
  }

  .now {
    margin: 0;
    border-radius: 8px;
  }

  .next {
    margin-top: 0;
  }

  .notes {
    padding-top: 10px;
  }
}
</style>
