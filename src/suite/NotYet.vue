<script setup lang="ts">
import FolioShell from './FolioShell.vue'
import { useSuite } from './suite'

// Stands in for a part that is not built yet. Docs, Slides and Chronicle replace it in App.vue.
const suite = useSuite()
</script>

<template>
  <FolioShell>
    <section class="not-yet">
      <h1>{{ suite.part.name }}</h1>
      <p>{{ suite.part.name }} opens here soon. Your data is safe in Hypersona.</p>
    </section>
  </FolioShell>
</template>
