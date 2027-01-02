import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'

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

test('the mark on "Connect again" stays white at night, and the icons follow the text, on the screen only', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.route('**/tasks', route => route.fulfill({ contentType: 'text/html', body: HTML }))
  await page.goto('/tasks', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  const filter = (selector: string) => page.locator(selector).first().evaluate(picture => window.getComputedStyle(picture).filter)
  const line = () => page.locator('.folio svg.icon').first().evaluate(icon => window.getComputedStyle(icon).stroke.match(/\d+/g)!.slice(0, 3).map(Number))
  const light = async () => Math.min(...await line()) > 128
  expect(await light()).toBe(true)
  await page.emulateMedia({ colorScheme: 'dark', media: 'print' })
  expect(await light()).toBe(false)
  await page.emulateMedia({ colorScheme: 'dark', media: 'screen' })

  // Access taken back at Hypersona: the next answer is a 401.
  await page.evaluate(() => {
    const { server } = window as unknown as { server: { fetch: typeof fetch } }
    server.fetch = () => Promise.resolve(new Response(null, { status: 401 }))
    window.dispatchEvent(new Event('focus'))
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('button', { name: 'Connect again' })).toBeVisible({ timeout: 20_000 })
  expect(await ground(page)).toBe(NIGHT)
  expect(await filter('.hs-connect img')).toBe('none')
})

test('a cover changes with the light, and its drawing stands whole at both', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ colorScheme: 'light' })
  await openPlan(page, 'lines')
  await page.locator('.page-head').hover()
  await page.getByRole('button', { name: 'Add cover' }).click()
  await page.getByRole('button', { name: 'Lisbon', exact: true }).click()
  const cover = page.locator('.cover img:visible')
  const drawn = () => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)
  await expect(cover).toHaveAttribute('src', '/covers/lisbon.svg')
  await expect.poll(drawn).toBe(true)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(cover).toHaveAttribute('src', '/covers/lisbon-night.svg')
  await expect.poll(drawn).toBe(true)
  // Round v326 draws this one high, from its ground up. Paper gets the drawing by day, which is there before it is asked for.
  const height = () => page.locator('.cover').evaluate(box => box.clientHeight)
  expect(await height()).toBe(304)
  await expect.poll(() => page.locator('.cover .on-paper').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' })
  await expect(cover).toHaveAttribute('src', '/covers/lisbon.svg')
  await page.emulateMedia({ media: 'screen', colorScheme: 'dark' })

  await page.locator('.cover').hover()
  await page.getByRole('button', { name: 'Change cover' }).click()
  await page.getByRole('button', { name: 'Sea', exact: true }).click()
  await expect(cover).toHaveAttribute('src', '/covers/sea-night.svg')
  expect(await height()).toBe(220)
})
