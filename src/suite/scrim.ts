/**
 * Closing a dialog by a press on the dim backdrop around it, only when the press both started and ended there.
 *
 * `@click.self` alone closed a dialog whose content changed under the finger: on a phone a tap selects a tab on its
 * mousedown, the dialog shrinks, and the click of the same tap lands on the backdrop (tapping Upload in Add to slide
 * closed the dialog, so nothing could be uploaded).
 */
export function backdrop(close: () => void) {
  let pressed = false
  return {
    onPointerdown(event: PointerEvent) {
      pressed = event.target === event.currentTarget
    },
    onClick(event: MouseEvent) {
      const started = pressed
      pressed = false
      if (started && event.target === event.currentTarget) close()
    },
  }
}
