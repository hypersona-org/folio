<script setup lang="ts">
import { computed } from 'vue'
import type { PlacedSuggestion, Suggestion } from './tracked'
import { label, readable, summary } from './tracked'
import type { MediaKind } from '@/suite/media'
import paperclip from './icons/paperclip.svg'
import eye from './icons/eye.svg'
import videoTile from './icons/video-tile.svg'
import pdfTile from './icons/pdf-tile.svg'
import agent from './icons/agent.svg'
import { Button } from '@/components/ui/button'

// The right panel of the approved Slides frame (v45, 384:11193): suggestions as tracked changes, the files the deck
// links to, and what the deck is.
export interface Attachment {
  iri: string
  kind: MediaKind
  name: string
  /** The slides that link to it, one-based. */
  slides: number[]
  /** A `data:` address for an image's thumbnail, once fetched. */
  thumbnail?: string
  size?: string
}

const props = defineProps<{
  placed: readonly PlacedSuggestion[]
  stale: readonly Suggestion[]
  attachments: readonly Attachment[]
  slideCount: number
  author?: string
  busy?: boolean
  /** On a phone the panel shows in a sheet, one part at a time (Figma v53, 463:9011). Unset shows all three. */
  only?: 'suggestions' | 'attachments' | 'about'
}>()

const emit = defineEmits<{
  accept: [suggestion: Suggestion]
  reject: [suggestion: Suggestion]
  acceptAll: []
  focus: [slide: number]
  view: [attachment: Attachment]
}>()

const count = computed(() => props.placed.length)
const shows = (part: 'suggestions' | 'attachments' | 'about') => props.only === undefined || props.only === part

function where(attachment: Attachment): string {
  const kind = { image: 'Image', video: 'Video', file: 'PDF' }[attachment.kind]
  const slides = attachment.slides.length === 0 ? '' : attachment.kind === 'file'
    ? ` · linked on slide ${attachment.slides.join(', ')}`
    : ` · slide ${attachment.slides.join(', ')}`
  return `${kind}${slides}${attachment.size === undefined ? '' : ` · ${attachment.size}`}`
}
</script>

<template>
  <aside class="panel" :class="{ single: only !== undefined }" aria-label="About this deck">
    <section v-if="shows('suggestions')" aria-labelledby="suggestions-heading">
      <div class="heading-row">
        <h2 id="suggestions-heading">
          Suggestions
        </h2>
        <span class="panel-count agent">{{ count }}</span>
        <span class="grow" />
        <Button v-if="count > 0" variant="link" size="xs" class="link" :disabled="busy" @click="emit('acceptAll')">
          Accept all
        </Button>
      </div>
      <ul class="cards">
        <li v-for="item in placed" :key="item.suggestion.id">
          <article class="suggestion" @click="emit('focus', item.slide)">
            <!-- The card's words are the control that goes to the slide, so it takes the focus and Enter as a button. -->
            <button type="button" class="card-focus" @click.stop="emit('focus', item.slide)">
              <span class="kicker">{{ label(item) }}</span>
              <span class="text">{{ summary(item) }}</span>
            </button>
            <div class="card-actions">
              <Button size="xs" class="accept" :disabled="busy" @click.stop="emit('accept', item.suggestion)">
                Accept
              </Button>
              <Button variant="outline" size="xs" class="reject" :disabled="busy" @click.stop="emit('reject', item.suggestion)">
                Reject
              </Button>
            </div>
          </article>
        </li>
        <li v-for="item in stale" :key="item.id">
          <article class="suggestion stale">
            <p class="kicker">
              Out of date
            </p>
            <p class="text">
              The deck changed where this suggestion was. {{ (item.after ?? '').trim() === '' ? '' : `It would add "${readable(item.after ?? '')}".` }}
            </p>
            <div class="card-actions">
              <Button variant="outline" size="xs" class="reject" :disabled="busy" @click.stop="emit('reject', item)">
                Dismiss
              </Button>
            </div>
          </article>
        </li>
      </ul>
      <p v-if="count === 0 && stale.length === 0" class="panel-note">
        No suggestions. When an agent you allowed suggests a change, it shows here and on the slide, and the deck changes
        only when you accept it.
      </p>
    </section>

    <hr v-if="only === undefined">

    <section v-if="shows('attachments')" aria-labelledby="attachments-heading">
      <div class="heading-row">
        <img :src="paperclip" alt="" width="14" height="14">
        <h2 id="attachments-heading">
          In this deck
        </h2>
        <span class="panel-count">{{ attachments.length }}</span>
      </div>
      <ul class="files">
        <li v-for="file in attachments" :key="file.iri" class="file-row">
          <img v-if="file.kind === 'image' && file.thumbnail" class="thumbnail" :src="file.thumbnail" alt="" width="36" height="36">
          <span v-else-if="file.kind === 'image'" class="tile image-tile" />
          <span v-else class="tile" :class="file.kind === 'video' ? 'video-tile' : 'pdf-tile'">
            <img :src="file.kind === 'video' ? videoTile : pdfTile" alt="" width="16" height="16">
          </span>
          <span class="file-text">
            <span class="file-name">{{ file.name }}</span>
            <span class="file-where">{{ where(file) }}</span>
          </span>
          <span class="grow" />
          <Button variant="ghost" size="icon-xs" class="file-view" :aria-label="`View ${file.name}`" @click="emit('view', file)">
            <img :src="eye" alt="" width="15" height="15">
          </Button>
        </li>
      </ul>
      <p class="panel-note">
        Each file is stored on its own next to the deck in your Hypersona. The Markdown only links to it, so other apps
        can open the same photo.
      </p>
    </section>

    <hr v-if="only === undefined">

    <section v-if="shows('about')" aria-labelledby="about-heading" class="about">
      <h2 id="about-heading">
        About this deck
      </h2>
      <div v-if="author" class="fact">
        <img :src="agent" alt="" width="24" height="24">
        <span>
          <span class="fact-main">Made by {{ author }}</span>
          <span class="fact-sub">As the deck's author line says</span>
        </span>
      </div>
      <div class="fact">
        <span class="m-tile">M</span>
        <span>
          <span class="fact-main">Stored as one Markdown file</span>
          <span class="fact-sub">Marp format, kind: Deck · {{ slideCount }} {{ slideCount === 1 ? 'slide' : 'slides' }}</span>
        </span>
      </div>
    </section>

    <span v-if="only === undefined" class="grow-v" />
    <p v-if="shows('about')" class="panel-note footer-note">
      Present, or save as PDF from the browser. Every app you allow to read decks sees this same file.
    </p>
  </aside>
</template>

<style scoped>
.panel {
  width: 280px;
  flex: none;
  height: 100%;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  border-left: 1px solid #e9e9e7;
  background: #fff;
  font-family: var(--folio-sans);
  color: #37352f;
}

section {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.heading-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

h2 {
  margin: 0;
  font: 600 14px/17px var(--folio-sans);
}

.panel-count {
  padding: 1px 7px;
  border-radius: 8px;
  background: #f1f1ef;
  color: #787774;
  font: 600 12px/15px var(--folio-sans);
}

.panel-count.agent {
  background: #eceafd;
  color: #5b4fe0;
}

.grow {
  flex: 1;
}

.link {
  padding: 0;
  color: #5b4fe0;
  font-weight: 600;
}

.cards,
.files {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.files {
  gap: 8px;
}

.suggestion {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border: 1px solid #e9e9e7;
  border-radius: 10px;
  background: #fafaf9;
  cursor: pointer;
}

.card-focus {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.card-focus:focus-visible {
  outline: 2px solid #5b4fe0;
  outline-offset: 3px;
  border-radius: 4px;
}

.card-focus .kicker,
.card-focus .text {
  display: block;
}

.kicker {
  margin: 0;
  font: 600 11px/13px var(--folio-sans);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #5b4fe0;
}

.text {
  margin: 0;
  font: 400 12px/17px var(--folio-sans);
}

.card-actions {
  display: none;
  gap: 6px;
  margin-top: 6px;
}

.suggestion:hover .card-actions,
.suggestion:focus-within .card-actions,
.stale .card-actions {
  display: flex;
}

.card-actions :deep(button) {
  font-weight: 600;
}

/* A touch screen has no hover: Accept and Reject always show, at a size a finger can hit. */
@media (hover: none) {
  .card-actions {
    display: flex;
  }

  .card-actions :deep(button) {
    height: 36px;
    padding: 0 14px;
    font-size: 13px;
  }
}

/* Accepting is the agent's colour in the frame. */
.accept {
  background: #5b4fe0;
}

.stale .kicker {
  color: #a5a29c;
}

hr {
  width: 100%;
  margin: 0;
  border: 0;
  border-top: 1px solid #e9e9e7;
}

.file-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border: 1px solid #e9e9e7;
  border-radius: 10px;
  background: #fff;
}

.thumbnail,
.tile {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 6px;
  object-fit: cover;
}

.tile {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.video-tile {
  background: #eaf0fb;
}

.pdf-tile {
  background: #fbeaea;
}

.image-tile {
  background: #e9e8e4;
}

.file-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.file-name {
  font: 500 12px/15px var(--folio-sans);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-where {
  font: 400 11px/13px var(--folio-sans);
  color: #787774;
  white-space: nowrap;
}


.panel-note {
  margin: 0;
  font: 400 11px/15px var(--folio-sans);
  color: #a5a29c;
}

.about {
  gap: 14px;
}

.fact {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
}

.fact > span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.fact-main {
  font: 500 12px/15px var(--folio-sans);
}

.fact-sub {
  font: 400 12px/15px var(--folio-sans);
  color: #787774;
}

.m-tile {
  width: 24px;
  height: 24px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #f6e7ee;
  color: #b23a68;
  font: 700 11px/13px var(--folio-display);
}

.grow-v {
  flex: 1;
}

.footer-note {
  font-size: 12px;
  line-height: 17px;
}

/* In the phone sheet the panel is the sheet's body: no border, no own scroll, no padding of its own. */
.panel.single {
  width: 100%;
  height: auto;
  padding: 0;
  border: 0;
  overflow: visible;
}

/* The sheet's tabs name the part and its count; only Accept all stays from the heading row. */
.panel.single .heading-row > :not(.link):not(.grow),
.panel.single .about h2 {
  display: none;
}

.panel.single .heading-row:not(:has(.link)) {
  display: none;
}

.panel.single .text {
  font-size: 15px;
  line-height: 21px;
}

@media (max-width: 899px) {
  .panel:not(.single) {
    width: 100%;
    height: auto;
    overflow: visible;
    border-left: 0;
    border-top: 1px solid #e9e9e7;
  }
}
</style>
