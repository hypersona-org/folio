import type { Ref } from 'vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/** The style sheet caps a menu at a line at this height. */
const TALLEST = 364

/**
 * Where a menu that belongs to a line of the page stands: under the line when there is room, as in the frame; above it
 * otherwise. The room is the visible part of the page: on a phone it ends at the keyboard (the formatting row gives way
 * to the menu) and starts under the phone bar. When the whole menu fits on neither side it takes the larger one and
 * scrolls, so it never covers the line or runs under the keyboard. Only the visual viewport tells where the keyboard
 * starts (iOS Safari keeps `window.innerHeight`).
 */
export function useLineMenu(menu: Ref<HTMLElement | undefined>, line: () => { at: DOMRect, query: string }, size: (screen: number) => { width: number, margin: number }) {
  const height = ref(0)
  /** The side of the line the menu opened on. Typing makes it shorter, and it stays there instead of jumping over the line. */
  const side = ref<'over' | 'under'>()
  const viewport = ref({ top: 0, bottom: typeof window === 'undefined' ? 960 : window.innerHeight, width: typeof window === 'undefined' ? 1440 : window.innerWidth })
  function measure() {
    const vv = typeof window === 'undefined' ? undefined : window.visualViewport
    if (vv != null) viewport.value = { top: vv.offsetTop, bottom: vv.offsetTop + vv.height, width: vv.width }
    else if (typeof window !== 'undefined') viewport.value = { top: 0, bottom: window.innerHeight, width: window.innerWidth }
    if (menu.value !== undefined) height.value = Math.min(menu.value.scrollHeight, TALLEST)
    if (height.value > 0) side.value ??= height.value <= viewport.value.bottom - 8 - (line().at.bottom + 8) ? 'under' : 'over'
  }
  /** The keyboard came or went: the room is another one. */
  function resized() {
    side.value = undefined
    measure()
  }
  onMounted(() => {
    measure()
    window.visualViewport?.addEventListener('resize', resized)
    window.visualViewport?.addEventListener('scroll', measure)
  })
  onBeforeUnmount(() => {
    window.visualViewport?.removeEventListener('resize', resized)
    window.visualViewport?.removeEventListener('scroll', measure)
  })
  watch(line, () => void nextTick(measure))

  return computed(() => {
    const { at } = line()
    const { top: shown, bottom: end, width: screen } = viewport.value
    const first = shown + 56
    const last = end - 8
    const wanted = height.value
    const over = at.top - 8 - first
    const under = last - (at.bottom + 8)
    const { width, margin } = size(screen)
    const left = `${Math.max(margin, Math.min(at.left - 2, screen - width - margin))}px`
    if (wanted <= over && side.value === 'over') return { left, top: `${at.top - 8 - wanted}px` }
    if (wanted <= under || under >= over) return { left, top: `${at.bottom + 8}px`, maxHeight: `${Math.max(120, under)}px` }
    return { left, top: `${first}px`, maxHeight: `${over}px` }
  })
}

/** The keys that go to an open menu while the caret stays in the page. */
export type MenuKey = 'ArrowUp' | 'ArrowDown' | 'Enter' | 'Escape'

/** Which of the choices is the current one: the arrow keys go round, and it stays in view in a menu that scrolls. */
export function useCurrent(menu: Ref<HTMLElement | undefined>, pressed: () => { key: MenuKey } | undefined, query: () => string, on: { count: () => number, pick: (at: number) => void, close: () => void }) {
  const current = ref(0)
  watch(query, () => (current.value = 0))
  watch(pressed, (now) => {
    if (now === undefined) return
    const count = on.count()
    if (now.key === 'Escape' || (now.key === 'Enter' && current.value >= count)) on.close()
    else if (now.key === 'Enter') on.pick(current.value)
    else if (count > 0) current.value = (current.value + (now.key === 'ArrowDown' ? 1 : count - 1)) % count
    void nextTick(() => menu.value?.querySelector('[aria-selected=true]')?.scrollIntoView?.({ block: 'nearest' }))
  })
  return current
}
