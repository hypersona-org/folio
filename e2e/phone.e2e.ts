import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'

// Laurens, 5 Dec 2026: the installed apps zoomed in on a double tap on a phone. Every element takes
// touch-action: manipulation, which turns off double-tap zoom and the tap delay but keeps pinch zoom. (The Connect
// button draws in its own shadow root; there the page's value applies through its host element.)
test('a double tap does not zoom the page, and pinch zoom stays allowed', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('a:visible, button:visible').first()).toBeVisible()
  const found = await page.evaluate((selectors) => Object.fromEntries(selectors.flatMap((s) => {
    const el = document.querySelector(s)
    return el ? [[s, getComputedStyle(el).touchAction]] : []
  })), ['html', 'body', 'main', '#app', 'h1', 'h2', 'p', 'a', 'button'])
  expect(Object.keys(found).length).toBeGreaterThan(3)
  for (const [selector, touchAction] of Object.entries(found)) expect(touchAction, selector).toBe('manipulation')
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content')
  expect(viewport).not.toMatch(/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\D|$)/)
})

// The bar at the bottom goes while a person types. It came back before the tap that ended the typing had landed, and took it.
test('a tap low on the screen while typing lands on what was tapped', async ({ page }) => {
  await openPlan(page, 'lines')
  await page.locator('.page-title').tap()
  await expect(page.locator('.folio-tabs')).toBeHidden()
  const bar = page.getByRole('region', { name: 'Suggestions' })
  await bar.getByRole('button', { name: 'Accept all' }).tap()
  await expect(bar).toHaveCount(0)
  await expect(page.locator('.folio-tabs')).toBeVisible()
})
