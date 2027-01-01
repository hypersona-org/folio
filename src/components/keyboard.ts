import { onBeforeUnmount, onMounted, ref } from 'vue'

/** How high the keyboard of this device last was: what takes its place is as high, so nothing else on the screen moves. */
const lastHeight = ref(0)

/**
 * Where the keyboard of a phone is. Only the visual viewport tells: `window.innerHeight` shrinks with the keyboard on
 * some phones (iOS Safari among them) and not on others. All distances are in the layout viewport, as `position: fixed`
 * counts them.
 */
export function useKeyboard() {
  /** True while the keyboard covers a part of the page. */
  const up = ref(false)
  /** The bottom of what is visible, or undefined where the browser does not tell. */
  const bottom = ref<number>()
  function measure() {
    const seen = window.visualViewport
    if (seen == null) return
    const scale = seen.scale ?? 1
    // The height is compared without `offsetTop`: iOS moves the visible part down over the page while the keyboard is up.
    const covered = Math.round(document.documentElement.clientHeight - seen.height * scale)
    // The bars of a browser take less than this, and no keyboard does.
    up.value = covered > 120
    bottom.value = seen.offsetTop + seen.height
    if (up.value && scale === 1) lastHeight.value = covered
  }
  onMounted(() => {
    measure()
    window.visualViewport?.addEventListener('resize', measure)
    window.visualViewport?.addEventListener('scroll', measure)
  })
  onBeforeUnmount(() => {
    window.visualViewport?.removeEventListener('resize', measure)
    window.visualViewport?.removeEventListener('scroll', measure)
  })
  return { up, bottom, height: lastHeight, measure }
}
