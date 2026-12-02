<script setup lang="ts">
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/literata'
import { computed } from 'vue'
import ConnectButton from '@/components/ConnectButton.vue'
import type { Config } from '@/session'
import FolioMark from '@/suite/FolioMark.vue'
import docsIcon from '@/suite/icons/docs.svg'
import hypersonaGlyph from '@/suite/icons/hypersona-glyph.svg'
import slidesIcon from '@/suite/icons/slides.svg'
import tasksIcon from '@/suite/icons/tasks.svg'
import type { FolioPartId, PartId } from '@/suite/parts'
import { PARTS } from '@/suite/parts'
import { partHref } from '@/suite/suite'
import { HOME, SIGNED_OUT } from './content'

// The page before Connect, one for each part of Folio (approved round v51), with the Folio top bar and footer. The picture in the middle is the built app and a consent card, drawn
// here and stored nowhere.
// `home` is Folio's home: one page for all three parts, each with its own section below the picture.
const props = defineProps<{ config?: Config, part: FolioPartId | 'home', note?: string, busy: boolean }>()
defineEmits<{ connect: [] }>()

const copy = computed(() => (props.part === 'home' ? HOME : SIGNED_OUT[props.part]))
/** One consent covers all of Folio: Hypersona names the app, not the part. */
const name = 'Folio'

const FOLIO: { id: FolioPartId, label: string, icon: string, tile: string }[] = [
  { id: 'tasks', label: 'Tasks', icon: tasksIcon, tile: 'purple' },
  { id: 'docs', label: 'Docs', icon: docsIcon, tile: 'green' },
  { id: 'slides', label: 'Slides', icon: slidesIcon, tile: 'pink' },
]

/** Where another part runs, when this copy serves it. Signed out, so no persona to carry along. */
function href(id: PartId): string | undefined {
  return props.config === undefined ? undefined : partHref(props.config, id, undefined)
}

const host = computed(() => {
  const base = props.config?.parts[props.part === 'home' ? 'tasks' : props.part]
  return base === undefined ? window.location.host : new URL(base).host
})
</script>

<template>
  <main class="welcome so is-folio" :class="`part-${part}`">
    <header class="so-top">
      <span class="so-word so-word-folio">
        <svg class="so-stack" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
          <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#b23a68" transform="translate(8.29 18.7) rotate(14)" />
          <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#1e7666" transform="translate(13.56 15.62) rotate(4)" />
          <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#6b4bc2" transform="translate(20.14 12.39) rotate(-8)" />
        </svg>
        <span>folio</span>
      </span>

      <nav class="so-parts" aria-label="Folio apps">
        <component
          :is="href(item.id) ? 'a' : 'span'"
          v-for="item in FOLIO"
          :key="item.id"
          class="so-part"
          :class="{ current: item.id === part }"
          :href="href(item.id)"
          :aria-current="item.id === part ? 'page' : undefined"
        >
          <span class="so-tile" :class="item.tile"><img :src="item.icon" alt="" width="12" height="12"></span>
          {{ item.label }}
        </component>
      </nav>

      <component :is="href('chronicle') ? 'a' : 'span'" class="so-sibling" :href="href('chronicle')">
        <span class="so-sibling-label">Also try</span>
        <span class="so-word so-word-chronicle is-small">
          <svg width="22" height="14" viewBox="0 0 34 21" aria-hidden="true"><path d="M4 17a13 13 0 0 1 26 0Z" fill="currentColor" /><rect x="0" y="18" width="34" height="2.5" rx="1.25" fill="#1e1b18" /></svg>
          <span>Chronicle</span>
        </span>
      </component>
    </header>

    <section class="so-hero">
      <p class="so-kicker">
        <span class="so-new">New</span>{{ copy.kicker }}
      </p>
      <h1 class="so-title">
        {{ copy.lead }}<br> <span class="so-mark">you own.</span>
      </h1>
      <p class="so-body">
        {{ copy.body }}
      </p>
      <div class="so-connect">
        <p v-if="note" class="so-note" role="status">
          {{ note }}
        </p>
        <ConnectButton :busy="busy" @connect="$emit('connect')" />
        <p class="so-small">
          Hypersona asks you first, and you can stop {{ name }} any time.
        </p>
      </div>
    </section>

    <div class="so-stage-row" aria-hidden="true">
      <div class="so-stage">
        <span class="so-sun" />
        <span class="so-hill" />
        <figure class="so-window">
          <div class="so-window-bar">
            <span class="so-dots"><i /><i /><i /></span>
            <span class="so-host">{{ host }}</span>
          </div>
          <img :src="copy.shot" alt="" width="1440" height="960">
        </figure>
        <div class="so-consent">
          <div class="so-consent-app">
            <FolioMark :size="25" />
            <span class="so-consent-name is-folio-name">folio</span>
            <span class="so-reviewed">Reviewed by Hypersona</span>
          </div>
          <p class="so-consent-title">
            {{ name }} would like to use your Personal persona
          </p>
          <div v-for="row in copy.rows" :key="row.kind" class="so-consent-row">
            <span>
              <span class="so-consent-kind">{{ row.kind }}</span>
              <span class="so-consent-actions">{{ row.actions }}</span>
            </span>
            <span class="so-switch" :class="{ on: row.on }" />
          </div>
          <div class="so-consent-buttons">
            <span>Don't allow</span>
            <span class="allow">Allow</span>
          </div>
        </div>
        <p class="so-agent">
          <i />{{ copy.note }}
        </p>
      </div>
    </div>

    <section v-if="part === 'home'" class="so-apps" aria-label="The apps of Folio">
      <article v-for="item in FOLIO" :key="item.id" class="so-app" :class="`part-${item.id}`">
        <a class="so-app-shot" :href="href(item.id)" tabindex="-1" aria-hidden="true">
          <img :src="SIGNED_OUT[item.id].shot" alt="" width="1440" height="960" loading="lazy">
        </a>
        <p class="so-app-name">
          <span class="so-tile" :class="item.tile"><img :src="item.icon" alt="" width="12" height="12"></span>
          {{ item.label }}
        </p>
        <h2>{{ SIGNED_OUT[item.id].lead }} <span class="so-mark">you own.</span></h2>
        <p class="so-app-body">
          {{ SIGNED_OUT[item.id].body }}
        </p>
        <p class="so-app-kicker">
          {{ SIGNED_OUT[item.id].kicker }}
        </p>
        <component :is="href(item.id) ? 'a' : 'span'" class="so-app-open" :href="href(item.id)">
          Open {{ item.label }} <span aria-hidden="true">→</span>
        </component>
      </article>
    </section>

    <ol class="so-steps">
      <li v-for="([title, text], i) in copy.steps" :key="title">
        <span class="so-step-number">{{ i + 1 }}</span>
        <h2>{{ title }}</h2>
        <p>{{ text }}</p>
      </li>
    </ol>

    <footer class="so-foot">
      <div class="so-suite">
        <span class="so-word so-word-folio is-footer">
          <svg class="so-stack" width="21" height="21" viewBox="0 0 30 30" aria-hidden="true">
            <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#b23a68" transform="translate(8.29 18.7) rotate(14)" />
            <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#1e7666" transform="translate(13.56 15.62) rotate(4)" />
            <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#6b4bc2" transform="translate(20.14 12.39) rotate(-8)" />
          </svg>
          <span>folio</span>
        </span>
        <nav class="so-foot-links" aria-label="All apps">
          <component :is="href(id) ? 'a' : 'span'" v-for="id in (['tasks', 'docs', 'slides', 'chronicle'] as const)" :key="id" class="so-foot-link" :href="href(id)">
            {{ id === 'chronicle' ? 'Chronicle' : PARTS[id].name.replace('Folio ', '') }}
          </component>
        </nav>
      </div>
      <nav class="so-foot-links" aria-label="Legal">
        <a class="so-foot-link" href="/legal/terms">Terms</a>
        <a class="so-foot-link" href="/legal/privacy">Privacy</a>
        <a class="so-foot-link" href="/legal/providers">Providers</a>
      </nav>
      <p class="so-made">
        <span>Your work stays in</span>
        <!-- Kept together: on a narrow phone the line breaks before them, never before the dot. -->
        <span class="so-made-where">
          <span class="so-hypersona"><img :src="hypersonaGlyph" alt="" width="28" height="21">Hypersona</span>
          <span>· hosted in the EU</span>
        </span>
      </p>
    </footer>
  </main>
</template>

<style scoped>
.so {
  --so-bg: #fff;
  --so-ink: #37352f;
  --so-muted: #787774;
  --so-faint: #9b9a97;
  --so-line: #e9e9e7;
  --so-soft: #f7f7f5;
  --so-kicker-bg: #efeafe;
  --so-kicker: #5b4fe0;
  --so-mark: #fbe7a1;
  --so-stage-from: #edf5e8;
  --so-stage-to: #fcf2e0;
  --so-sun: #fadfa5;
  --so-hill: #cfe1bf;
  --so-ui: 'Inter Variable', 'Inter', system-ui, sans-serif;
  --so-display: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', var(--so-ui);
  --so-text: var(--so-ui);
  --so-brand: 'Chivo Variable', 'Chivo', var(--so-ui);
  --so-consent: 'IBM Plex Sans Variable', 'IBM Plex Sans', var(--so-ui);

  position: relative;
  z-index: 1;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--so-bg);
  color: var(--so-ink);
  font: 400 14px/20px var(--so-ui);
  -webkit-font-smoothing: antialiased;
}

.so *,
.so *::before,
.so *::after {
  box-sizing: border-box;
}

:where(.so) a {
  color: inherit;
  text-decoration: none;
}

.so a:focus-visible {
  outline: 2px solid var(--so-kicker);
  outline-offset: 2px;
  border-radius: 6px;
}

.so.part-docs,
.so-app.part-docs {
  --so-mark: #d9e3ff;
  --so-stage-from: #edf2fc;
  --so-stage-to: #f2edfc;
  --so-sun: #cfdafb;
  --so-hill: #d9e1f9;
}

.so.part-slides,
.so-app.part-slides {
  --so-mark: #ffdbe6;
  --so-stage-from: #fcedf2;
  --so-stage-to: #fcf2e6;
  --so-sun: #fbcfd4;
  --so-hill: #fadce2;
}


/* Top bar */

.so-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 20px 48px;
}

.so-word {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

.so-stack {
  overflow: visible;
}

.so-word-folio > span {
  color: #37352f;
  font: 800 32px/38px 'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif;
  font-variation-settings: 'opsz' 96;
  letter-spacing: -0.05em;
}

.so-word-chronicle {
  gap: 8px;
  color: #e2684a;
}

.so-word-chronicle > span {
  font: italic 400 36px/44px 'Instrument Serif', 'Times New Roman', serif;
  letter-spacing: -0.01em;
}

.so-word.is-small {
  gap: 5px;
}

.so-word-folio.is-small > span {
  font-size: 18px;
  line-height: 25px;
  font-weight: 700;
  letter-spacing: -0.03em;
}

.so-word-chronicle.is-small > span {
  font-size: 20.4px;
  line-height: 27px;
}

.so-word.is-footer {
  gap: 7px;
}

.so-word-folio.is-footer > span {
  font-size: 22.4px;
  line-height: 27px;
}

.so-word-chronicle.is-footer > span {
  font-size: 23.8px;
  line-height: 31px;
}

.so-parts {
  display: flex;
  gap: 2px;
  padding: 4px;
  border-radius: 10px;
  background: #f7f7f5;
}

.so-part {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px 7px 12px;
  border-radius: 7px;
  color: #787774;
  font: 500 14px/20px var(--so-ui);
}

a.so-part:hover {
  color: #37352f;
}

.so-part.current {
  background: #fff;
  box-shadow: 0 1px 3px rgb(56 51 46 / 8%);
  color: #37352f;
  font-weight: 600;
}

.so-tile {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 5px;
}

.so-tile.purple {
  background: #6940a5;
}

.so-tile.green {
  background: #0f7b6c;
}

.so-tile.pink {
  background: #ad1a72;
}

.so-sibling {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
}

.so-sibling-label {
  color: var(--so-faint);
  font: 400 14px/20px var(--so-ui);
}

/* Hero */

.so-hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
  padding: 72px 24px 56px;
  text-align: center;
}

.so-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px 5px 6px;
  border-radius: 999px;
  background: var(--so-kicker-bg);
  color: var(--so-kicker);
  font: 500 13px/16px var(--so-ui);
}

.so-new {
  padding: 2px 8px;
  border-radius: 999px;
  background: #5b4fe0;
  color: #fff;
  font: 600 12px/15px var(--so-ui);
}


.so-title {
  margin: 0;
  color: var(--so-ink);
  font: 800 80px/84px var(--so-display);
  font-variation-settings: 'opsz' 14;
  text-wrap: balance;
}


.so-mark {
  position: relative;
  display: inline-block;
  isolation: isolate;
  white-space: nowrap;
}

.so-mark::before {
  position: absolute;
  z-index: -1;
  top: 0.625em;
  right: -9px;
  left: -9px;
  height: 0.375em;
  border-radius: 6px;
  background: var(--so-mark);
  content: '';
  transform: rotate(1.5deg);
}


.so-body {
  max-width: 640px;
  margin: 0;
  color: var(--so-muted);
  font: 400 20px/30px var(--so-text);
}


.so-connect {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding-top: 8px;
}

.so-small {
  margin: 0;
  color: var(--so-faint);
  font: 400 13px/16px var(--so-ui);
}

.so-note {
  margin: 0 0 4px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--so-soft);
  color: var(--so-ink);
  font: 500 14px/20px var(--so-ui);
}

/* The picture: the built app in a window, the consent card and one agent note. */

.so-stage-row {
  padding: 0 48px 24px;
}

.so-stage {
  position: relative;
  overflow: hidden;
  height: 700px;
  border-radius: 32px;
  background: linear-gradient(90deg, var(--so-stage-from), var(--so-stage-to));
}

.so-sun {
  position: absolute;
  top: -60px;
  right: 44px;
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: var(--so-sun);
}

.so-hill {
  position: absolute;
  top: 520px;
  left: -200px;
  width: calc(100% + 456px);
  height: 500px;
  border-radius: 50%;
  background: var(--so-hill);
}

.so-window {
  position: absolute;
  top: 64px;
  left: 12.5%;
  width: 75%;
  margin: 0;
  overflow: hidden;
  border: 1px solid rgb(56 51 46 / 8%);
  border-radius: 12px 12px 0 0;
  background: #fff;
  box-shadow: 0 24px 60px rgb(56 51 46 / 14%);
}

.so-window-bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 32px;
  border-bottom: 1px solid #efefec;
  background: #f7f7f5;
}

.so-dots {
  position: absolute;
  left: 16px;
  display: flex;
  gap: 6px;
}

.so-dots i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #e0dfdc;
}

.so-host {
  color: var(--so-faint);
  font: 400 12px/15px var(--so-ui);
}

.so-window img {
  display: block;
  width: 100%;
  height: auto;
}

.so-consent {
  position: absolute;
  bottom: 40px;
  left: 40px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 328px;
  padding: 22px;
  border: 0.78px solid #e8e0f0;
  border-radius: 17px;
  background: #fff;
  box-shadow: 0 20px 40px rgb(56 51 46 / 18%);
  color: #251540;
  font-family: var(--so-consent);
  text-align: left;
}

.so-consent-app {
  display: flex;
  align-items: center;
  gap: 8px;
}

.so-consent-name {
  font: 700 17px/19px var(--so-brand);
  letter-spacing: -0.015em;
}

.so-consent-name.is-folio-name {
  font: 800 17px/19px 'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif;
  font-variation-settings: 'opsz' 96;
  letter-spacing: -0.03em;
}

.so-reviewed {
  padding: 3px 8px;
  border-radius: 77px;
  background: #eadff8;
  font: 500 9.4px/12.5px var(--so-consent);
}

.so-consent-title {
  margin: 0;
  font: 700 17px/22px var(--so-brand);
  letter-spacing: -0.015em;
}

.so-consent-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  border-top: 0.78px solid #e8e0f0;
}

.so-consent-row > span:first-child {
  display: flex;
  flex-direction: column;
  gap: 1.5px;
}

.so-consent-kind {
  font: 600 11.7px/15.6px var(--so-consent);
}

.so-consent-actions {
  color: #6d5a8a;
  font: 400 10.1px/14px var(--so-consent);
}

.so-switch {
  position: relative;
  flex: none;
  width: 25px;
  height: 14px;
  border: 1px solid #e3dde9;
  border-radius: 7px;
  background: #f4f1f7;
}

.so-switch::after {
  position: absolute;
  top: 1px;
  left: 1px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgb(37 21 64 / 20%);
  content: '';
}

.so-switch.on {
  border-color: #0b6e99;
  background: #0b6e99;
}

.so-switch.on::after {
  left: 12px;
}

.so-consent-buttons {
  display: flex;
  gap: 8px;
}

.so-consent-buttons span {
  flex: 1;
  padding: 9px 12px;
  border: 1.17px solid #e8e0f0;
  border-radius: 9.4px;
  font: 600 11.7px/15.6px var(--so-consent);
  text-align: center;
}

.so-consent-buttons .allow {
  border-color: #7c5cbf;
  background: #7c5cbf;
  color: #fef9f6;
}

.so-agent {
  position: absolute;
  top: 420px;
  right: 48px;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 10px 16px 10px 14px;
  border-radius: 999px;
  background: #37352f;
  box-shadow: 0 10px 24px rgb(56 51 46 / 20%);
  color: #fff;
  font: 500 13px/16px var(--so-ui);
  white-space: nowrap;
}


.so-agent i {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #8f86f0;
}


/* Folio's home: one card per app, below the picture. */

.so-apps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 24px;
  max-width: 1344px;
  margin: 0 auto;
  padding: 72px 48px 0;
}

.so-app {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 16px 24px;
  border: 1px solid var(--so-line);
  border-radius: 24px;
  background: var(--so-bg);
}

.so-app-shot {
  display: block;
  width: 100%;
  aspect-ratio: 3 / 2;
  margin-bottom: 8px;
  overflow: hidden;
  border-radius: 14px;
  background: linear-gradient(90deg, var(--so-stage-from), var(--so-stage-to));
}

.so-app-shot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top left;
}

.so-app-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 8px;
  font: 600 14px/20px var(--so-ui);
}

.so-app h2 {
  margin: 0 8px;
  font: 700 26px/32px var(--so-display);
  font-variation-settings: 'opsz' 14;
  text-wrap: balance;
}

.so-app-body {
  margin: 0 8px;
  color: var(--so-muted);
  font: 400 15px/23px var(--so-ui);
}

.so-app-kicker {
  margin: 0 8px;
  color: var(--so-kicker);
  font: 500 13px/18px var(--so-ui);
}

.so-app-open {
  margin: auto 8px 0;
  padding-top: 8px;
  color: var(--so-ink);
  font: 600 14px/20px var(--so-ui);
}

a.so-app-open:hover {
  text-decoration: underline;
}

/* How it works */

.so-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 384px));
  justify-content: space-between;
  gap: 48px;
  max-width: 1248px;
  margin: 0 auto;
  padding: 72px 0 80px;
  list-style: none;
}

.so-steps li {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.so-step-number {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--so-line);
  border-radius: 50%;
  background: var(--so-soft);
  font: 700 15px/20px var(--so-display);
}


.so-steps h2 {
  margin: 0;
  font: 700 22px/28px var(--so-display);
  font-variation-settings: 'opsz' 14;
}


.so-steps p {
  margin: 0;
  color: var(--so-muted);
  font: 400 15px/23px var(--so-ui);
}

/* Footer */

.so-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px 32px;
  padding: 28px 96px 36px;
  background: var(--so-soft);
}

.so-suite,
.so-foot-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 20px;
}

.so-foot-link {
  color: var(--so-muted);
  font: 500 14px/17px var(--so-ui);
}

a.so-foot-link:hover {
  color: var(--so-ink);
}

.so-made {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 0;
  color: var(--so-muted);
  font: 400 14px/17px var(--so-ui);
}

.so-made-where {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
}

.so-hypersona {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #251540;
  font: 700 19.2px/22.4px var(--so-brand);
  letter-spacing: -0.02em;
}

/* Between a tablet and a wide screen the window would be too small to read: only the card and the note stay. */

@media (max-width: 1100px) {
  .so-stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 28px;
    height: auto;
    padding: 28px 24px;
  }

  .so-window {
    display: none;
  }

  .so-hill {
    top: auto;
    bottom: -330px;
  }

  .so-consent,
  .so-agent {
    position: relative;
    inset: auto;
  }

  .so-consent {
    width: min(100%, 328px);
  }

  .so-steps {
    padding: 72px 48px 80px;
  }

  .so-apps {
    grid-template-columns: minmax(0, 1fr);
    max-width: 640px;
  }
}

@media (max-width: 760px) {
  .so-top {
    padding: 16px 20px;
  }

  .so-parts,
  .so-sibling {
    display: none;
  }

  .so-hero {
    gap: 20px;
    padding: 12px 24px 32px;
  }

  .so-kicker {
    font-size: 12px;
  }

  .so-title {
    font-size: 44px;
    line-height: 46px;
  }


  .so-body {
    font-size: 17px;
    line-height: 25px;
  }


  .so-stage-row {
    padding: 0 24px;
  }

  .so-stage {
    border-radius: 24px;
  }

  .so-sun {
    right: -70px;
  }

  .so-agent {
    max-width: 100%;
    white-space: normal;
  }

  .so-steps {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
    padding: 56px 24px 48px;
  }

  .so-apps {
    gap: 16px;
    padding: 48px 24px 0;
  }

  .so-foot {
    flex-direction: column;
    align-items: flex-start;
    padding: 24px 24px 36px;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .so-window,
  .so-consent,
  .so-agent {
    animation: so-rise 500ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }

  .so-consent {
    animation-delay: 120ms;
  }

  .so-agent {
    animation-delay: 240ms;
  }
}

@keyframes so-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
}
</style>
