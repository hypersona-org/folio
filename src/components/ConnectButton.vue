<script setup lang="ts">
import '@hypersona-org/sdk/assets/connect-button.css'
import glyph from '@hypersona-org/sdk/assets/connect-glyph-brand.svg'
import { CONNECT_LABEL } from '@hypersona-org/sdk/connect'

// The approved Connect with Hypersona button (component set 50:73, Style=Brand 50:31): the SDK's own stylesheet and
// glyph, so every Folio part and Chronicle look like any other Hypersona app. The label can only change for
// "Connect again", the same button on the lost access card.
withDefaults(defineProps<{ busy?: boolean, label?: string }>(), { busy: false, label: CONNECT_LABEL })
defineEmits<{ connect: [] }>()
</script>

<template>
  <button type="button" class="hs-connect connect" :disabled="busy" :aria-busy="busy" @click="$emit('connect')">
    <img :src="glyph" alt="" width="26" height="20">
    <span>{{ label }}</span>
  </button>
</template>

<style scoped>
/* The stylesheet names IBM Plex Sans; the app ships the variable cut of it. */
.hs-connect {
  font-family: 'IBM Plex Sans Variable', 'IBM Plex Sans', sans-serif;
}
</style>
