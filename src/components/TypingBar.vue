<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useKeyboard } from './keyboard'

/**
 * The bar above the keyboard of a phone (round v336): one floating row of keys wherever a person types in Folio. A panel
 * can take the place of the keyboard; it is as high as the keyboard was, so the row stays where it is.
 */
const props = defineProps<{
  label: string
  /** The panel is there in place of the keyboard. */
  open?: boolean
}>()
const emit = defineEmits<{
  /** Where the top of the bar is on the screen, after it moved: what is typed on stays above it. */
  placed: [top: number]
}>()

const root = ref<HTMLElement>()
const pill = ref<HTMLElement>()
const { up, bottom, height, measure } = useKeyboard()
const panelHeight = computed(() => height.value > 0 ? height.value : 320)

/** The panel went and the keyboard is on its way: the row waits at its height instead of falling and coming back. */
const waiting = ref(false)
let wait: ReturnType<typeof setTimeout> | undefined
function stopWaiting() {
  clearTimeout(wait)
  waiting.value = false
}
watch(() => props.open, (open) => {
  stopWaiting()
  // A device that showed no keyboard yet may have keys of its own: nothing comes up then.
  if (open === true || height.value === 0 || up.value) return
  waiting.value = true
  wait = setTimeout(stopWaiting, 700)
})
watch(up, (now) => { if (now) stopWaiting() })

const low = computed(() => props.open === true || waiting.value)
/**
 * The bar hangs on a line at the bottom of what is visible and grows up from there, so its own height is never measured.
 * With a panel the line is the bottom of the screen: the panel stands behind the keyboard while that slides away.
 */
const place = computed(() => low.value || bottom.value === undefined ? { bottom: '0px' } : { top: `${bottom.value}px` })

/** Tells the rest of the page how much the bar and what is under it cover, for a note and the end of the text. */
function tell() {
  const top = pill.value?.getBoundingClientRect().top
  if (top === undefined) return
  const covered = Math.max(0, document.documentElement.clientHeight - top)
  document.documentElement.style.setProperty('--typing', `${Math.round(covered)}px`)
  emit('placed', top)
}
watch([place, low, up, panelHeight], () => void nextTick(tell))
onMounted(() => {
  measure()
  void nextTick(tell)
})
onBeforeUnmount(() => {
  clearTimeout(wait)
  document.documentElement.style.removeProperty('--typing')
})

/**
 * A tap on a key keeps the caret where it is, and with it the keyboard. A field in the bar takes the focus as usual.
 * On `mousedown`, not on `pointerdown`: with that iPhone Safari drops the click.
 */
function keepCaret(event: MouseEvent) {
  if ((event.target as Element).closest('input') === null) event.preventDefault()
}

/** Takes the focus from the text, so the keyboard goes and the panel is seen. */
const take = () => root.value?.focus({ preventScroll: true })
defineExpose({ take })
</script>

<template>
  <div ref="root" class="typing-bar" :class="{ 'on-keys': up && !low }" :style="place" role="toolbar" :aria-label="label" tabindex="-1" @mousedown="keepCaret">
    <div class="typing-stand">
      <slot name="over" />
      <div ref="pill" class="typing-pill">
        <slot />
      </div>
      <div v-if="low" class="typing-panel" :style="{ height: `${panelHeight}px` }">
        <slot v-if="open" name="panel" />
      </div>
    </div>
  </div>
</template>

<style>
/* Two classes each: the parts of Folio give every button in them the look of text. */
.typing-bar { position: fixed; right: 0; left: 0; z-index: 24; height: 0; outline: none; color: var(--f2-text); font: 500 15px/20px var(--f2-ui-font); -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
.typing-bar.typing-bar .typing-stand { position: absolute; right: 0; bottom: 0; left: 0; }
.typing-bar.typing-bar .typing-pill { display: flex; align-items: center; gap: 2px; box-sizing: border-box; height: 52px; margin: 0 8px calc(8px + env(safe-area-inset-bottom)); padding: 0 6px; border-radius: 18px; background: var(--f2-card); box-shadow: var(--f2-raise); }
/* iOS keeps reporting the room for the home indicator while the keyboard or a panel covers it. */
.typing-bar.typing-bar.on-keys .typing-pill, .typing-bar.typing-bar .typing-pill:not(:last-child) { margin-bottom: 8px; }
.typing-bar.typing-bar .typing-key { display: flex; flex: none; align-items: center; justify-content: center; gap: 6px; min-width: 44px; height: 40px; padding: 0; border: 0; border-radius: 12px; background: none; color: inherit; font: inherit; white-space: nowrap; cursor: pointer; }
.typing-bar.typing-bar .typing-key:is([aria-pressed='true'], [aria-expanded='true']) { background: var(--f2-agent-bg); color: var(--f2-agent); }
.typing-bar.typing-bar .typing-key.main { min-width: 40px; margin-right: 4px; background: var(--f2-solid); color: var(--f2-on-solid); }
.typing-bar.typing-bar .typing-key.wide { padding: 0 13px 0 11px; margin-left: 0; font-weight: 600; }
.typing-bar.typing-bar .typing-key[aria-disabled='true'] { color: var(--f2-ring); }
.typing-bar.typing-bar .typing-key:active { background: var(--f2-hover); }
.typing-bar.typing-bar button:focus-visible { outline: 2px solid var(--f2-agent); outline-offset: -2px; }
.typing-bar.typing-bar .typing-chip { display: flex; align-items: center; gap: 6px; height: 36px; min-width: 0; margin-right: 2px; padding: 0 11px; border: 0; border-radius: 11px; background: var(--f2-hover); color: inherit; font: 500 14px/20px var(--f2-ui-font); white-space: nowrap; cursor: pointer; }
.typing-bar.typing-bar .typing-chip > span { overflow: hidden; text-overflow: ellipsis; }
.typing-bar.typing-bar .typing-chip > svg { flex: none; }
.typing-bar.typing-bar .typing-grow { flex: 1; }
.typing-bar.typing-bar .typing-rule { flex: none; width: 1px; height: 22px; margin: 0 4px; background: var(--f2-line); }
.typing-bar.typing-bar .typing-field { display: flex; flex: 1; align-items: center; gap: 9px; min-width: 0; height: 40px; padding: 0 4px 0 8px; color: var(--f2-muted); }
.typing-bar.typing-bar .typing-field input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: none; background: none; color: var(--f2-text); font: 400 16px/20px var(--f2-ui-font); -webkit-user-select: text; user-select: text; }
.typing-bar.typing-bar .typing-field input::placeholder { color: var(--f2-faint); }
.typing-bar.typing-bar .typing-go { flex: none; height: 38px; padding: 0 15px; border: 0; border-radius: 12px; background: var(--f2-solid); color: var(--f2-on-solid); font: 600 15px/20px var(--f2-ui-font); cursor: pointer; }
.typing-bar.typing-bar .typing-said { width: fit-content; margin: 0 8px 8px; padding: 9px 14px; border-radius: 12px; background: var(--f2-card); box-shadow: var(--f2-raise); color: var(--f2-red-text); font: 500 14px/20px var(--f2-ui-font); }
.typing-bar.typing-bar .typing-panel { box-sizing: border-box; overflow: hidden auto; overscroll-behavior: contain; padding: 14px 12px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid var(--f2-line); background: var(--f2-side); }
.typing-bar.typing-bar .typing-row { display: flex; gap: 8px; margin-bottom: 10px; }
.typing-bar.typing-bar .typing-row > .typing-tile { flex: 1 1 0; }
.typing-bar.typing-bar .typing-tile { display: flex; align-items: center; justify-content: center; gap: 7px; box-sizing: border-box; min-width: 0; height: 46px; padding: 0 2px; border: 0; border-radius: 12px; background: var(--f2-card); box-shadow: var(--f2-soft); color: inherit; font: 500 14px/18px var(--f2-ui-font); white-space: nowrap; cursor: pointer; }
.typing-bar.typing-bar .typing-tile:is([aria-pressed='true'], [aria-checked='true']) { background: var(--f2-agent-bg); box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--f2-agent) 62%, transparent); color: var(--f2-agent); }
.typing-bar.typing-bar .typing-tile[aria-disabled='true'] { opacity: 0.45; }
.typing-bar.typing-bar .typing-tile.up { flex-direction: column; gap: 5px; height: 58px; font-size: 12.5px; line-height: 16px; }
.typing-bar.typing-bar .typing-tile.quiet { height: 40px; background: none; box-shadow: none; color: var(--f2-muted); }
.typing-bar.typing-bar .typing-tile.red { color: var(--f2-red-text); }
.typing-bar.typing-bar .typing-tile.own { flex-direction: column; align-items: flex-start; justify-content: space-between; height: 78px; padding: 11px 12px; box-shadow: none; font-weight: 600; }
.typing-bar.typing-bar .typing-tile.blue { background: var(--f2-blue-bg); color: var(--f2-blue); }
.typing-bar.typing-bar .typing-tile.green { background: var(--f2-green-bg); color: var(--f2-green-text); }
.typing-bar.typing-bar .typing-tile.orange { background: var(--f2-orange-bg); color: var(--f2-orange-text); }
.typing-bar.typing-bar .typing-group { display: flex; margin-bottom: 10px; border-radius: 12px; background: var(--f2-card); box-shadow: var(--f2-soft); }
.typing-bar.typing-bar .typing-group > .typing-tile { flex: 1; background: none; box-shadow: none; }
.typing-bar.typing-bar .typing-group > .typing-tile[aria-pressed='true'] { box-shadow: none; }
.typing-bar.typing-bar .typing-label { margin: 2px 2px 9px; color: var(--f2-muted); font: 600 13px/18px var(--f2-ui-font); }

/* The narrowest phones: seven keys in one row. */
@media (max-width: 359px) {
  .typing-bar.typing-bar .typing-key { min-width: 37px; }
  .typing-bar.typing-bar .typing-rule { margin: 0 2px; }
}
</style>
