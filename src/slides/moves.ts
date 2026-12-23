const ON = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'])
const BACK = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'])

/** The slide a key goes to while presenting, from slide `at` of `count`. Undefined for a key that moves nothing. */
export function slideFor(key: string, at: number, count: number): number | undefined {
  if (ON.has(key)) return within(at + 1, count)
  if (BACK.has(key)) return within(at - 1, count)
  if (key === 'Home') return 0
  if (key === 'End') return within(count - 1, count)
  return undefined
}

/** `at` as the index of a slide that is there: the first one of an empty deck. */
export function within(at: number, count: number): number {
  return Math.max(Math.min(at, count - 1), 0)
}
