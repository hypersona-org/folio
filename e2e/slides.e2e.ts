import { expect, test } from '@playwright/test'

// Typing on a slide: the slide stands in a frame that runs no script, and the field lies over its words. Only a real
// browser draws the frame, so only here is it known that the field covers the words in the same letters.
const HTML = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/test/suite.ts"></script></html>'

for (const [what, size] of [['desktop', { width: 1440, height: 900 }], ['phone', undefined]] as const) {
  test(`a new deck takes its title and its points on the slide itself, on a ${what}`, async ({ page }) => {
    test.setTimeout(60_000)
    if (size !== undefined) await page.setViewportSize(size)
    await page.route('**/slides', route => route.fulfill({ contentType: 'text/html', body: HTML }))
    // A dev server that starts cold reloads the page once while it prepares the libraries, so the page is opened twice.
    await page.goto('/slides', { waitUntil: 'networkidle' })
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'New slides' }).click()
    const title = page.getByRole('textbox', { name: 'Title' })
    await expect(title).toBeFocused()
    await page.keyboard.type('Open studio day')
    const drawn = page.locator('.stage-box iframe').contentFrame()
    await expect(drawn.locator('h1')).toContainText('Open studio day')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'New slide', exact: true }).click()
    await page.getByRole('button', { name: /^Title and points/ }).click()
    const point = drawn.locator('li').first()
    await expect(point).toBeVisible()
    await page.keyboard.press('Escape')
    // The slide is drawn anew once the field is gone, and the point measured just then is not on the page any more.
    let drawnAt = await point.boundingBox()
    await expect(async () => {
      drawnAt = await point.boundingBox()
      expect(drawnAt).not.toBeNull()
    }).toPass()
    const box = drawnAt!
    await page.mouse.click(box.x + 20, box.y + box.height / 2)
    const field = page.getByRole('textbox', { name: 'A point' })
    await expect(field).toHaveValue('A point')
    if (size !== undefined) {
      const at = (await field.boundingBox())!
      expect(Math.abs(at.y - box.y), 'the field lies over the words').toBeLessThanOrEqual(2)
      expect(Math.abs(at.height - box.height)).toBeLessThanOrEqual(3)
    }
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Doors open at ten')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Clay for everyone')
    await page.keyboard.press('Escape')
    await expect(drawn.locator('li')).toHaveText([/Doors open at ten/, /Clay for everyone/, /Another point/, /One more/])
    await expect(page.getByRole('button', { name: /^Slide \d: / })).toHaveCount(2)
  })
}

test('every button of the bar over the slide is on the screen, wide or narrow', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.route('**/slides', route => route.fulfill({ contentType: 'text/html', body: HTML }))
  await page.goto('/slides', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'New slides' }).click()
  await page.keyboard.type('Open studio day')
  await page.keyboard.press('Escape')
  const bar = page.getByRole('toolbar', { name: 'This slide' })
  for (const [width, rows] of [[1440, 1], [1280, 1], [1024, 2], [900, 2], [390, 2], [320, 2]] as const) {
    await page.setViewportSize({ width, height: 800 })
    await expect(bar.getByRole('button', { name: 'Present' })).toBeVisible()
    await expect(async () => {
      const boxes = await bar.locator('button').evaluateAll(all => all.map(el => el.getBoundingClientRect()).map(({ left, right, top, height }) => ({ left, right, middle: top + height / 2 })))
      // The layout, five looks, from a page, add, Markdown, again, delete and Present.
      expect(boxes).toHaveLength(12)
      for (const { left, right } of boxes) {
        expect(left).toBeGreaterThanOrEqual(0)
        expect(right, `on a screen of ${width}`).toBeLessThanOrEqual(width)
      }
      expect(new Set(boxes.map(({ middle }) => Math.round(middle / 10))).size, `rows on a screen of ${width}`).toBe(rows)
    }).toPass({ timeout: 5_000 })
  }
})
