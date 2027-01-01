import { useIntervalFn } from '@vueuse/core'
import { computed, ref } from 'vue'

/** How long the talk runs, from the moment presenting starts. It can wait, and start again from zero. */
export function useClock() {
  /** What ran before the last pause, and since when it runs again. */
  const before = ref(0)
  const since = ref<number | undefined>(Date.now())
  const now = ref(Date.now())
  useIntervalFn(() => { now.value = Date.now() }, 250)

  const shown = computed(() => {
    const seconds = Math.floor((before.value + (since.value === undefined ? 0 : Math.max(now.value - since.value, 0))) / 1000)
    const parts = [Math.floor(seconds / 60) % 60, seconds % 60]
    if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600))
    return parts.map(part => String(part).padStart(2, '0')).join(':')
  })

  return {
    shown,
    waits: computed(() => since.value === undefined),
    pauseOrGoOn: () => {
      if (since.value === undefined) {
        since.value = now.value = Date.now()
        return
      }
      before.value += Date.now() - since.value
      since.value = undefined
    },
    restart: () => {
      before.value = 0
      if (since.value !== undefined) since.value = now.value = Date.now()
    },
  }
}
