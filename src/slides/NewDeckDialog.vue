<script setup lang="ts">
import Icon from '@/components/Icon.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { backdrop } from '@/suite/scrim'
import type { StarterKey, ThemeKey } from './templates'
import { DECK_THEMES, previewSlides, STARTERS, starterMarkdown } from './templates'
import PhoneSheet from './PhoneSheet.vue'
import SlidePreview from './SlidePreview.vue'

// The New deck dialog of Figma v67 (desktop 524:9684, phone sheet 526:9696): a name, a theme and a starter deck. The
// galleries draw each starter in the chosen theme with the name typed, so the person sees the deck they will get.
const props = defineProps<{ phone?: boolean, name?: string }>()
const emit = defineEmits<{ make: [name: string, markdown: string], close: [] }>()

const name = ref(props.name ?? '')
const theme = ref<ThemeKey>('paper')
const starter = ref<StarterKey>('blank')
const field = ref<HTMLInputElement>()
const scrim = backdrop(() => emit('close'))

/** What the cover shows while the name is empty, as the deck will be named then. */
const shownName = computed(() => name.value.trim() || 'Untitled deck')
const swatch = (key: ThemeKey) => starterMarkdown('blank', 'Aa', key)

/** A phone sheet closes itself on a tap outside; on a desktop the dimmed page around the dialog does. */
const listeners = computed(() => props.phone
  ? { close: () => emit('close') }
  : { pointerdown: scrim.onPointerdown, click: scrim.onClick })

/** On a phone a starter's note leaves out the slide count, as the sheet in the frame does. */
function shortNote(note: string): string {
  const rest = note.replace(/^\d+ slides · /, '')
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

function make() {
  emit('make', shownName.value, starterMarkdown(starter.value, name.value, theme.value))
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !props.phone) emit('close')
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  // On a phone the sheet opens at its top, with its title, rather than scrolled to the field.
  field.value?.focus({ preventScroll: props.phone })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <component :is="phone ? PhoneSheet : 'div'" v-bind="phone ? { label: 'New deck' } : { class: 'new-scrim' }" v-on="listeners">
    <form class="new-deck" :class="{ phone }" :role="phone ? undefined : 'dialog'" :aria-modal="phone ? undefined : 'true'" :aria-label="phone ? undefined : 'New deck'" @submit.prevent="make">
      <header class="new-head">
        <h2 class="new-title">
          New deck
        </h2>
        <kbd v-if="!phone" class="esc">Esc</kbd>
      </header>

      <div class="new-top">
        <label class="new-name">
          <span class="new-label">Name</span>
          <input ref="field" v-model="name" class="new-field" type="text" placeholder="Untitled deck" autocomplete="off" maxlength="200">
          <span v-if="!phone" class="new-hint">Shown on the cover and in the slide footer. You can rename the deck later.</span>
        </label>
        <div class="new-themes">
          <span id="new-theme-label" class="new-label">Theme</span>
          <div class="theme-row" role="radiogroup" aria-labelledby="new-theme-label">
            <button
              v-for="t in DECK_THEMES"
              :key="t.key"
              type="button"
              role="radio"
              class="theme-card"
              :class="{ on: theme === t.key }"
              :aria-checked="theme === t.key"
              :aria-label="`${t.name}: ${t.note}`"
              @click="theme = t.key"
            >
              <SlidePreview :markdown="swatch(t.key)" :label="t.name" />
              <span class="theme-name">{{ t.name }}</span>
            </button>
          </div>
        </div>
      </div>

      <section class="new-start" aria-labelledby="new-start-label">
        <header class="start-head">
          <h3 id="new-start-label" class="new-label start-label">
            Start from
          </h3>
          <span v-if="!phone" class="new-hint">Each one is a normal deck: change or remove any slide after.</span>
        </header>
        <div class="starters" role="radiogroup" aria-labelledby="new-start-label">
          <button
            v-for="s in STARTERS"
            :key="s.key"
            type="button"
            role="radio"
            class="starter"
            :class="{ on: starter === s.key }"
            :aria-checked="starter === s.key"
            :aria-label="`${s.name}: ${s.note}`"
            @click="starter = s.key"
            @dblclick="starter = s.key; make()"
          >
            <span class="starter-shots">
              <template v-for="(index, n) in phone ? [0] : previewSlides(s.key)" :key="index">
                <SlidePreview :class="n === 0 ? 'shot-cover' : 'shot-small'" :markdown="starterMarkdown(s.key, shownName, theme)" :index="index" :label="s.name" />
              </template>
            </span>
            <span class="starter-text">
              <span class="starter-name">{{ s.name }}</span>
              <span class="starter-note">{{ phone ? shortNote(s.note) : s.note }}</span>
            </span>
            <span v-if="phone && starter === s.key" class="starter-check"><Icon name="tick" :size="14" /></span>
          </button>
        </div>
      </section>

      <footer class="new-foot">
        <span v-if="!phone" class="new-hint">Stored as one Markdown file in your Hypersona, like every deck.</span>
        <Button type="button" variant="outline" :size="phone ? 'lg' : 'default'" class="new-cancel" @click="emit('close')">
          Cancel
        </Button>
        <Button type="submit" :size="phone ? 'lg' : 'default'" class="new-make">
          Make deck
        </Button>
      </footer>
    </form>
  </component>
</template>

<style scoped>
.new-scrim {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--f2-veil);
}

.new-deck {
  --pink: var(--f2-pink);
  width: min(960px, 100%);
  max-height: calc(100dvh - 48px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: var(--f2-card);
  color: var(--f2-text);
  font-family: var(--folio-sans);
  box-shadow: var(--f2-raise);
}

.new-deck.phone {
  width: 100%;
  max-height: none;
  overflow: visible;
  border-radius: 0;
  box-shadow: none;
  gap: 12px;
}

.new-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px 24px 0;
}

.phone .new-head {
  padding: 0;
}

.new-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
}

.phone .new-title {
  font-size: 20px;
}

.esc {
  padding: 2px 8px;
  border: 1px solid var(--f2-line);
  border-radius: 4px;
  color: var(--f2-faint);
  font: 11px var(--folio-sans);
}

.new-top {
  display: grid;
  grid-template-columns: 1fr 340px;
  gap: 24px;
  padding: 18px 24px 20px;
  border-bottom: 1px solid var(--f2-line);
}

.phone .new-top {
  grid-template-columns: 1fr;
  gap: 12px;
  padding: 0;
  border: 0;
}

.new-name,
.new-themes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.new-label {
  font-size: 13px;
  color: var(--f2-muted);
}

.new-hint {
  font-size: 12px;
  color: var(--f2-faint);
}

.new-field {
  height: 40px;
  padding: 0 12px;
  border: 1.5px solid var(--f2-line-strong);
  border-radius: 8px;
  font: 16px var(--folio-sans);
  color: var(--f2-text);
  outline: none;
}

.new-field:focus {
  border-color: var(--f2-agent);
  box-shadow: 0 0 0 3px var(--f2-agent-bg);
}

.theme-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.theme-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 5px;
  border: 1px solid var(--f2-line);
  border-radius: 8px;
  background: var(--f2-card);
  text-align: left;
  cursor: pointer;
}

.theme-card.on {
  border: 2px solid var(--pink);
  padding: 4px;
}

.theme-name {
  font-size: 13px;
  color: var(--f2-muted);
}

.theme-card.on .theme-name {
  color: var(--f2-text);
  font-weight: 600;
}

.new-start {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 24px 22px;
  background: var(--f2-side);
}

.phone .new-start {
  padding: 0;
  background: none;
}

.start-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.start-label {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--f2-text);
}

.phone .start-label {
  font-size: 13px;
  font-weight: 400;
  color: var(--f2-muted);
}

.starters {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.phone .starters {
  grid-template-columns: 1fr;
  gap: 8px;
}

.starter {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px;
  border: 1px solid var(--f2-line);
  border-radius: 10px;
  background: var(--f2-card);
  text-align: left;
  cursor: pointer;
}

.starter.on {
  border: 2px solid var(--pink);
  padding: 8px;
}

.phone .starter {
  flex-direction: row;
  align-items: center;
  gap: 12px;
}

.starter-shots {
  display: grid;
  grid-template-columns: 2fr 1fr;
  align-items: start;
  gap: 4px;
}

.starter-shots .shot-cover {
  grid-row: span 2;
}

.phone .starter-shots {
  display: block;
  width: 84px;
  flex: none;
}

.starter-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.starter-name {
  font-size: 14px;
  font-weight: 600;
}

.starter-note {
  font-size: 12px;
  color: var(--f2-muted);
}

.starter-check {
  color: var(--pink);
  font-size: 14px;
}

.new-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 24px;
  border-top: 1px solid var(--f2-line);
}

.new-foot .new-hint {
  flex: 1;
}

.phone .new-foot {
  position: sticky;
  bottom: calc(-16px - env(safe-area-inset-bottom));
  padding: 10px 0 calc(16px + env(safe-area-inset-bottom));
  margin-bottom: calc(-16px - env(safe-area-inset-bottom));
  border: 0;
  background: var(--f2-card);
}

.phone .new-foot > :deep(button) {
  flex: 1;
}

.theme-card:focus-visible,
.starter:focus-visible {
  outline: 2px solid var(--f2-agent);
  outline-offset: 2px;
}
</style>
