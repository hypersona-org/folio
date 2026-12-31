import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// Light and dark in a real browser: what the device asks for, what the person chose, and what is printed.
const HTML = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/test/suite.ts"></script></html>'

const ground = (page: Page) => page.evaluate(() => window.getComputedStyle(document.body).backgroundColor)
const DAY = 'rgb(255, 255, 255)'
const NIGHT = 'rgb(26, 25, 23)'

test('Folio follows the device, keeps what the person chose, and prints by day', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.route('**/docs', route => route.fulfill({ contentType: 'text/html', body: HTML }))
  await page.goto('/docs', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  const light = page.getByRole('button', { name: 'Light colours' })
  await expect(light).toBeVisible()
  expect(await ground(page)).toBe(NIGHT)

  await page.emulateMedia({ colorScheme: 'dark', media: 'print' })
  expect(await ground(page)).toBe(DAY)
  await page.emulateMedia({ colorScheme: 'dark', media: 'screen' })
  expect(await ground(page)).toBe(NIGHT)

  await light.click()
  await expect(page.getByRole('button', { name: 'Dark colours' })).toBeVisible()
  expect(await ground(page)).toBe(DAY)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByRole('button', { name: 'Dark colours' })).toBeVisible()
  expect(await ground(page)).toBe(DAY)
})
