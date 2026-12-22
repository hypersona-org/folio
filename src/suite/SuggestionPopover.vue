<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Suggestion } from '@/docs/suggestions'
import { label, summary } from '@/docs/suggestions'
import { Button } from '@/components/ui/button'
import AgentMark from './AgentMark.vue'
import { ago } from './time'

/** The popover over a tracked change: who suggested it, why, and Accept, Reject or Reply. */
const props = defineProps<{ suggestion: Suggestion, at: DOMRect, stale: boolean, busy: boolean }>()
const emit = defineEmits<{ accept: [], reject: [], reply: [text: string], close: [] }>()

const replying = ref(false)
const text = ref('')
const box = ref<HTMLTextAreaElement>()
const when = computed(() => ago(props.suggestion.created))
/** Under the change, so it stays readable; above it when there is no room, clear of the bar at the foot of the page. */
const style = computed(() => {
  const width = 300
  const room = 260
  const foot = 84
  const left = Math.max(12, Math.min(props.at.left - 12, window.innerWidth - width - 12))
  const placed = { left: `${left}px`, width: `${width}px` }
  const under = props.at.bottom + 10
  if (under + room <= window.innerHeight - foot) return { ...placed, top: `${under}px` }
  if (props.at.top - room > 0) return { ...placed, bottom: `${window.innerHeight - props.at.top + 10}px` }
  return { ...placed, top: `${Math.max(12, window.innerHeight - foot - room)}px` }
})

async function startReply() {
  replying.value = true
  await nextTick()
  box.value?.focus()
}

function send() {
  const said = text.value.trim()
  if (said === '') return
  emit('reply', said)
  text.value = ''
  replying.value = false
}
</script>

<template>
  <button type="button" class="popover-away" aria-label="Close" tabindex="-1" @click="emit('close')" />
  <div class="suggestion-popover" role="dialog" :aria-label="`Suggested change: ${label(suggestion)}`" :style="style" @keydown.esc="emit('close')">
    <p class="popover-who">
      <AgentMark />
      <strong>{{ suggestion.author ?? 'Your assistant' }}</strong>
      <span>suggested<template v-if="when"> · {{ when }}</template></span>
    </p>
    <p v-if="suggestion.reason" class="popover-why">
      {{ suggestion.reason }}
    </p>
    <p v-if="stale" class="popover-why stale">
      The text this change was for is no longer in the page.
    </p>
    <!-- The page cannot show this change, so its words show here. -->
    <p v-if="stale" class="popover-why">
      {{ label(suggestion) }}: {{ summary(suggestion) }}
    </p>
    <ul v-if="suggestion.replies.length > 0" class="popover-replies">
      <li v-for="(r, i) in suggestion.replies" :key="i">
        <strong>{{ r.author ?? 'You' }}</strong> {{ r.text }}
      </li>
    </ul>
    <form v-if="replying" class="popover-reply" @submit.prevent="send">
      <textarea ref="box" v-model="text" rows="2" aria-label="Your reply" placeholder="Ask for a change or say why" @keydown.enter.exact.prevent="send" />
      <div class="popover-actions">
        <Button type="submit" size="sm" class="primary" :disabled="busy || text.trim() === ''">
          Send
        </Button>
        <Button type="button" variant="outline" size="sm" @click="replying = false">
          Cancel
        </Button>
      </div>
    </form>
    <div v-else class="popover-actions">
      <Button type="button" size="sm" class="primary" :disabled="busy || stale" @click="emit('accept')">
        Accept
      </Button>
      <Button type="button" variant="outline" size="sm" :disabled="busy" @click="emit('reject')">
        Reject
      </Button>
      <Button type="button" variant="outline" size="sm" :disabled="busy" @click="startReply">
        Reply
      </Button>
    </div>
  </div>
</template>
