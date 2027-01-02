import type { Page } from '@playwright/test'

/**
 * A browser on a computer has no keyboard on the screen. This one stands in for it: it takes the lower 336 px of the
 * page a moment after a field gets the focus, as on an iPhone, and goes when the field loses it. Call it before the page opens.
 */
export async function withKeyboard(page: Page) {
  await page.addInitScript(() => {
    const seen = new EventTarget()
    let covered = 0
    Object.defineProperties(seen, {
      height: { get: () => window.innerHeight - covered },
      width: { get: () => window.innerWidth },
      offsetTop: { value: 0 },
      offsetLeft: { value: 0 },
      scale: { value: 1 },
    })
    Object.defineProperty(window, 'visualViewport', { value: seen })
    let soon: number | undefined
    const follow = () => {
      window.clearTimeout(soon)
      soon = window.setTimeout(() => {
        let at = document.activeElement
        while (at?.shadowRoot?.activeElement != null) at = at.shadowRoot.activeElement
        const now = at?.matches('input, textarea, [contenteditable=true]') === true ? 336 : 0
        if (now === covered) return
        covered = now
        seen.dispatchEvent(new Event('resize'))
      }, 120)
    }
    window.addEventListener('focusin', follow)
    window.addEventListener('focusout', follow)
  })
  return { up: () => page.evaluate(() => window.innerHeight - window.visualViewport!.height > 0) }
}
