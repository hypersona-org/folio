<script setup lang="ts">
import { ref } from 'vue'
import type { ShareThing } from '@hypersona-org/sdk'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import PhoneSheet from '@/slides/PhoneSheet.vue'
import SharePanel from './SharePanel.vue'
import './share.css'

// The Share button of a part's top bar (round v235): a popover on a desktop, a bottom sheet on a phone. Without a thing
// to share (a view that is no place in storage, or one not stored yet) it stays, disabled, saying why.
// With `sheetOnly` it shows no button: a phone menu's Share entry opens its bottom sheet.
defineProps<{ title: string, what: string, thing?: ShareThing, along?: string, buttonClass?: string, sheetOnly?: boolean }>()

const open = ref(false)
const phone = () => globalThis.matchMedia?.('(max-width: 899px)').matches === true
const sheet = ref(false)

function press() {
  if (phone()) sheet.value = true
}

/** Opens the bottom sheet, for a phone menu's Share entry (round v235, 1253:324). */
defineExpose({ openSheet: () => { sheet.value = true } })
</script>

<template>
  <template v-if="sheetOnly" />
  <button v-else-if="thing === undefined" type="button" class="share-button" :class="buttonClass" disabled title="Open a list, page or deck to share it">
    Share
  </button>
  <Popover v-else v-model:open="open">
    <PopoverTrigger as-child>
      <button type="button" class="share-button" :class="buttonClass" @click="press">
        Share
      </button>
    </PopoverTrigger>
    <PopoverContent v-if="!phone()" align="end" class="share-pop" @open-auto-focus.prevent>
      <SharePanel :title="title" :what="what" :thing="thing" :along="along" />
    </PopoverContent>
  </Popover>
  <Teleport to="body">
    <div v-if="sheet && thing !== undefined" class="app folio-part">
      <PhoneSheet label="Share" @close="sheet = false">
        <SharePanel :title="title" :what="what" :thing="thing" :along="along" phone />
      </PhoneSheet>
    </div>
  </Teleport>
</template>
