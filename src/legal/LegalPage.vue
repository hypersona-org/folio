<script setup lang="ts">
import '@fontsource/instrument-serif/400.css'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/literata'
import { computed, watchEffect } from 'vue'
import type { Config } from '@/session'
import type { PartId } from '@/suite/parts'
import { PARTS } from '@/suite/parts'
import { LEGAL, longDate } from './documents'

// The terms, privacy notice and providers of Folio and Chronicle, at /legal/{name} on each app's own host. The text
// is the Markdown under legal/ (documents.ts). The Folio apps show it in Folio's look and Chronicle in Chronicle's,
// with the type and colours of each app's page before Connect (approved round v51). There is no frame for this page
// itself yet. Anyone can read it: it needs no connection to Hypersona.
const props = defineProps<{
  /** The document asked for; empty or unknown shows the first. */
  name: string
  part: PartId
  config?: Config
}>()

const chronicle = computed(() => props.part === 'chronicle')
const suite = computed(() => (chronicle.value ? 'Chronicle' : 'Folio'))
const document_ = computed(() => LEGAL.find(item => item.slug === props.name))
const shown = computed(() => document_.value ?? LEGAL[0])
const unknown = computed(() => props.name !== '' && document_.value === undefined)
/** Hypersona's own documents live on the Hypersona service this app connects to. */
const hypersona = computed(() => (props.config === undefined ? undefined : `${props.config.issuer}/legal/summary`))

watchEffect(() => {
  if (typeof document !== 'undefined' && shown.value) document.title = `${shown.value.nav} · ${suite.value}`
})
</script>

<template>
  <main class="legal" :class="chronicle ? 'is-chronicle' : 'is-folio'">
    <header class="legal-top">
      <a class="legal-word" href="/" :aria-label="`${PARTS[part].name}, home`">
        <svg v-if="chronicle" width="36" height="22" viewBox="0 0 34 21" aria-hidden="true"><path d="M4 17a13 13 0 0 1 26 0Z" fill="currentColor" /><rect x="0" y="18" width="34" height="2.5" rx="1.25" fill="#1e1b18" /></svg>
        <svg v-else width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
          <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#b23a68" transform="translate(8.29 18.7) rotate(14)" />
          <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#1e7666" transform="translate(13.56 15.62) rotate(4)" />
          <rect x="-9.3" y="-11.7" width="18.6" height="23.4" rx="4.2" fill="#6b4bc2" transform="translate(20.14 12.39) rotate(-8)" />
        </svg>
        <span>{{ chronicle ? 'Chronicle' : 'folio' }}</span>
      </a>
      <nav class="legal-nav" aria-label="Legal documents">
        <a
          v-for="item in LEGAL"
          :key="item.slug"
          :href="`/legal/${item.slug}`"
          :aria-current="item.slug === shown?.slug ? 'page' : undefined"
        >{{ item.nav }}</a>
      </nav>
      <a class="legal-back" href="/">Back to {{ PARTS[part].name }}</a>
    </header>

    <article v-if="shown" class="legal-text">
      <p v-if="unknown" class="legal-note" role="status">
        There is no document at this address. This is the {{ shown.nav.toLowerCase() }}.
      </p>
      <p v-if="shown.status === 'draft'" class="legal-note">
        <strong>Draft.</strong> This text is being reviewed and is not in force yet.
      </p>
      <p class="legal-version">
        Version {{ shown.version }} · {{ longDate(shown.date) }}
      </p>
      <!-- eslint-disable-next-line vue/no-v-html -- built from this app's own Markdown files, with raw HTML turned off -->
      <div class="legal-body" v-html="shown.html" />
    </article>

    <footer class="legal-foot">
      <span>{{ suite }} keeps your work in your Hypersona store.</span>
      <a v-if="hypersona" :href="hypersona">Hypersona’s own terms and privacy policy</a>
    </footer>
  </main>
</template>

<style>
.legal {
  --l-bg: #ffffff;
  --l-ink: #37352f;
  --l-text: #37352f;
  --l-muted: #787774;
  --l-line: #e9e9e7;
  --l-soft: #f7f7f5;
  --l-accent: #5b4fe0;
  --l-note: #efeafe;
  --l-ui: 'Inter Variable', 'Inter', system-ui, sans-serif;
  --l-title: 'Bricolage Grotesque Variable', 'Bricolage Grotesque', var(--l-ui);
  --l-body: var(--l-ui);
  --l-word: 800 26px/1 var(--l-title);

  min-height: 100vh;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--l-bg);
  color: var(--l-text);
  font: 400 16px/1.65 var(--l-body);
  -webkit-font-smoothing: antialiased;
}

.legal.is-chronicle {
  --l-bg: #fbf7f2;
  --l-ink: #1e1b18;
  --l-text: #3b352f;
  --l-muted: #7a716a;
  --l-line: #ece4da;
  --l-soft: #f8f2ea;
  --l-accent: #c4502f;
  --l-note: #fbe5dc;
  --l-ui: 'Instrument Sans Variable', system-ui, sans-serif;
  --l-title: 'Instrument Serif', 'Times New Roman', serif;
  --l-body: 'Literata Variable', Georgia, serif;
  --l-word: 400 30px/1 var(--l-title);
}

.legal *, .legal *::before, .legal *::after { box-sizing: border-box; }
.legal a:focus-visible { outline: 2px solid var(--l-accent); outline-offset: 2px; border-radius: 4px; }

.legal-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 32px;
  padding: 20px 96px;
  border-bottom: 1px solid var(--l-line);
  font: 500 14px/20px var(--l-ui);
}
.legal-word { display: inline-flex; align-items: center; gap: 10px; color: var(--l-ink); text-decoration: none; font: var(--l-word); letter-spacing: -.03em; }
.legal.is-chronicle .legal-word { letter-spacing: 0; }
.legal.is-chronicle .legal-word svg { color: #e2684a; }
.legal-nav { display: flex; flex-wrap: wrap; gap: 8px 22px; }
.legal-nav a, .legal-back { color: var(--l-muted); text-decoration: none; }
.legal-nav a:hover, .legal-back:hover { color: var(--l-ink); }
.legal-nav a[aria-current='page'] { color: var(--l-accent); }
.legal-back { margin-left: auto; }

.legal-text { flex: 1; width: 100%; max-width: 760px; margin: 0 auto; padding: 48px 24px 72px; }
.legal-note { margin: 0 0 14px; padding: 10px 14px; border-radius: 10px; background: var(--l-note); color: var(--l-ink); font: 400 14px/20px var(--l-ui); }
.legal-version { margin: 0 0 18px; color: var(--l-muted); font: 500 13px/18px var(--l-ui); }
.legal-body { overflow-wrap: break-word; }
.legal-body h1, .legal-body h2, .legal-body h3 { color: var(--l-ink); font-family: var(--l-title); text-wrap: balance; }
.legal-body h1 { margin: 0 0 24px; font-size: 40px; line-height: 1.1; font-weight: 700; letter-spacing: -.02em; }
.legal-body h2 { margin: 40px 0 12px; font-size: 24px; line-height: 1.25; font-weight: 700; letter-spacing: -.01em; }
.legal-body h3 { margin: 26px 0 8px; font-size: 18px; line-height: 1.3; font-weight: 600; }
.legal.is-chronicle .legal-body h1, .legal.is-chronicle .legal-body h2, .legal.is-chronicle .legal-body h3 { font-weight: 400; letter-spacing: 0; }
.legal.is-chronicle .legal-body h1 { font-size: 48px; }
.legal.is-chronicle .legal-body h2 { font-size: 30px; }
.legal.is-chronicle .legal-body h3 { font-size: 22px; }
.legal-body p { margin: 0 0 14px; }
.legal-body ul, .legal-body ol { margin: 0 0 14px; padding-left: 22px; }
.legal-body ul { list-style: disc; }
.legal-body ol { list-style: decimal; }
.legal-body li { margin-bottom: 6px; }
.legal-body a { color: var(--l-accent); text-underline-offset: 3px; }
.legal-body em { color: var(--l-muted); }
.legal-table { overflow-x: auto; margin: 0 0 18px; border: 1px solid var(--l-line); border-radius: 10px; }
.legal-table table { width: 100%; border-collapse: collapse; font: 400 14px/21px var(--l-ui); }
.legal-table th, .legal-table td { min-width: 130px; padding: 9px 13px; border-bottom: 1px solid var(--l-line); text-align: left; vertical-align: top; }
.legal-table th { background: var(--l-soft); color: var(--l-muted); font-weight: 500; }
.legal-table tr:last-child td { border-bottom: 0; }

.legal-foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 32px;
  padding: 24px 96px 32px;
  background: var(--l-soft);
  color: var(--l-muted);
  font: 500 14px/20px var(--l-ui);
}
.legal-foot a { color: var(--l-ink); text-underline-offset: 3px; }

@media (max-width: 900px) {
  .legal-top, .legal-foot { padding-left: 20px; padding-right: 20px; }
  .legal-back { margin-left: 0; }
  .legal-text { padding: 28px 20px 48px; }
  .legal-body h1, .legal.is-chronicle .legal-body h1 { font-size: 32px; }
  .legal-body h2, .legal.is-chronicle .legal-body h2 { font-size: 22px; margin-top: 32px; }
}
@media print {
  .legal-top, .legal-foot { display: none; }
}
</style>
