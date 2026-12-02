<script setup lang="ts">
import Icon from './Icon.vue'
import FolioMark from '@/suite/FolioMark.vue'
import PageCover from '@/tasks/PageCover.vue'

/** The Folio frame with placeholder rows, while Folio Tasks finishes connecting and has no notebook yet. */
const SMART: { name: string, icon: 'inbox' | 'star' | 'today' | 'calendar' }[] = [
  { name: 'Inbox', icon: 'inbox' },
  { name: 'Starred', icon: 'star' },
  { name: 'Today', icon: 'today' },
  { name: 'This week', icon: 'calendar' },
]
const ROWS: [number, number][] = [[180, 70], [240, 110], [130, 0], [200, 60], [160, 90], [220, 0]]
const LISTS = [150, 110, 130]
</script>

<template>
  <div class="folio phone-main">
    <nav class="folio-side" aria-hidden="true">
      <div class="folio-brand">
        <p class="folio-wordmark">
          <FolioMark />
          <span>folio</span>
        </p>
        <div class="persona-switch">
          <span class="persona-switch-picture" />
          <span class="bar" style="width: 96px" />
        </div>
      </div>
      <p class="folio-label">
        Pages
      </p>
      <ul class="lists folio-pages">
        <li v-for="smart in SMART" :key="smart.name" class="list-item folio-nav">
          <Icon :name="smart.icon" :size="16" />
          <span class="list-name folio-nav-name">{{ smart.name }}</span>
        </li>
      </ul>
      <ul class="lists folio-pages">
        <li v-for="width in LISTS" :key="width" class="list-placeholder folio-nav">
          <span class="bar" style="width: 18px" />
          <span class="bar" :style="{ width: `${width}px` }" />
        </li>
      </ul>
    </nav>
    <div class="folio-main">
      <header class="folio-top" />
      <div class="board view-list skeleton" role="status" aria-label="Opening Folio Tasks">
        <main class="todos" aria-hidden="true">
          <PageCover />
          <div class="page">
            <h1>Inbox</h1>
            <p class="page-summary" />
          </div>
          <ul class="rows">
            <li v-for="[title, second] in ROWS" :key="title" class="placeholder-row">
              <span class="box" />
              <span class="placeholder-lines">
                <span class="bar" :style="{ width: `${title}px` }" />
                <span v-if="second" class="bar thin" :style="{ width: `${second}px` }" />
              </span>
            </li>
          </ul>
        </main>
      </div>
    </div>
  </div>
</template>
