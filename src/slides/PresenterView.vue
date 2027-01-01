<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import SlideFrame from './SlideFrame.vue'
import type { ShownMedia } from './render'
import type { Slide } from './deck'

// The notes while presenting (round v326, screen 5.3): this slide with its notes under it, and beside it the time and the
// next slide. The bar of PresentMode.vue stays under it. The size of the notes and the two buttons of the clock are those
// of the presenter view before (v290), which the drawing leaves out.
const props = defineProps<{
  css: string
  drawn: readonly string[]
  slides: readonly Slide[]
  media: ReadonlyMap<string, ShownMedia>
  at: number
  clock: string
  /** The clock was paused. */
  waits: boolean
  /** The window for the audience: never asked for, open, or asked for and closed or blocked. Undefined on a phone. */
  second?: 'none' | 'open' | 'closed'
}>()
const emit = defineEmits<{ pause: [], restart: [] }>()
/** The size of the notes, as a place in SIZES. */
const size = defineModel<number>('size', { required: true })
const SIZES = [0.8, 1, 1.25, 1.5, 1.8]

const next = computed(() => props.slides[props.at + 1])
const notes = computed(() => (props.slides[props.at]?.notes ?? '').split(/\n\s*\n/).filter(part => part.trim() !== ''))

// A new slide starts at the top of its notes.
const root = ref<HTMLElement>()
watch(() => props.at, () => { root.value?.scrollTo?.({ top: 0 }) })
</script>

<template>
  <div ref="root" class="presenter" :class="{ phone: second === undefined }">
    <div class="main">
      <section class="now" aria-label="This slide">
        <SlideFrame :css="css" :slide="drawn[at]" :media="media" :label="`Slide ${at + 1}`" />
      </section>
      <section aria-label="Notes">
        <div v-if="notes.length > 0" class="words" :style="{ '--notes': SIZES[size] }">
          <p v-for="(part, i) in notes" :key="i">
            {{ part }}
          </p>
        </div>
        <p v-else class="words none">
          No notes for this one.
        </p>
      </section>
    </div>

    <div class="side">
      <section aria-label="Time">
        <p class="clock" role="timer">
          {{ clock }}
        </p>
        <p class="small">
          Slide {{ at + 1 }} of {{ slides.length }}
        </p>
        <div class="tools">
          <template v-if="second !== undefined">
            <button type="button" class="tool" @click="emit('pause')">
              {{ waits ? 'Go on' : 'Pause' }}
            </button>
            <button type="button" class="tool" @click="emit('restart')">
              Restart
            </button>
          </template>
          <button type="button" class="tool less" aria-label="Smaller notes" title="Smaller notes" :disabled="size === 0" @click="size--">
            A
          </button>
          <button type="button" class="tool larger" aria-label="Larger notes" title="Larger notes" :disabled="size === SIZES.length - 1" @click="size++">
            A
          </button>
        </div>
      </section>

      <section class="next" aria-label="Next">
        <h2>Next</h2>
        <div v-if="next" class="next-slide">
          <SlideFrame :css="css" :slide="drawn[at + 1]" :media="media" label="Next slide" />
        </div>
        <p v-else class="over">
          That was the last one.
        </p>
      </section>

      <p v-if="second !== undefined" class="small audience" role="status">
        {{ { none: 'Put the slides in a second window for the screen in the room.', open: 'The slides are in the second window.', closed: 'The second window is closed. Press “Second window” to open it again.' }[second] }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.presenter {
  display: grid;
  grid-template-columns: minmax(0, 2.1fr) minmax(230px, 1fr);
  gap: 36px;
  align-items: start;
  height: 100%;
  padding: 36px 40px 84px;
  overflow: auto;
  color: #fff;
  font: 400 15px/22px var(--f2-ui);
}

.presenter p,
.presenter h2 {
  margin: 0;
}

.now,
.next-slide {
  overflow: hidden;
  border-radius: 12px;
}

.words {
  --notes-size: 26px;

  margin-top: 26px;
  font: 400 calc(var(--notes-size) * var(--notes, 1))/1.5 var(--f2-ui);
  white-space: pre-line;
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

.presenter .words {
  margin-top: 26px;
}

.presenter .words p + p {
  margin-top: 14px;
}

.clock {
  font: 650 58px/1 var(--f2-display);
  font-variant-numeric: tabular-nums;
}

.small {
  color: #b8b4c6;
}

.presenter .clock + .small,
.presenter .audience {
  margin-top: 8px;
}

.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  margin: 10px 0 0 -10px;
}

.tool {
  min-width: 34px;
  height: 34px;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  background: none;
  color: #b8b4c6;
  font: 500 14px/1 var(--f2-ui);
}

.tool:hover:not(:disabled) {
  background: rgb(255 255 255 / 14%);
  color: #fff;
}

.tool:focus-visible {
  outline: 2px solid #a9a1f7;
}

.tool:disabled {
  opacity: 0.35;
}

.tool.larger {
  font-size: 19px;
}

.presenter h2 {
  margin: 26px 0 9px;
  font: 600 15px/20px var(--f2-ui);
}

@media (max-width: 899px) {
  .presenter {
    display: block;
    padding: calc(14px + env(safe-area-inset-top)) 14px calc(90px + env(safe-area-inset-bottom));
  }

  .words {
    --notes-size: 21px;
  }

  .presenter .words {
    margin-top: 16px;
  }

  .side {
    margin-top: 22px;
  }

  .next-slide {
    width: 60%;
  }

  .clock {
    font-size: 36px;
  }

  .tool {
    min-width: 44px;
    height: 44px;
  }
}
</style>
