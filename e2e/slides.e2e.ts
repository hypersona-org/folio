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
    // On a phone the tools step aside, so the slide stands higher now: the field is measured against the words as they are.
    let at = await field.boundingBox()
    let words = await point.boundingBox()
    await expect(async () => {
      [at, words] = await Promise.all([field.boundingBox(), point.boundingBox()])
      expect(at).not.toBeNull()
      expect(words).not.toBeNull()
    }).toPass()
    expect(Math.abs(at!.y - words!.y), 'the field lies over the words').toBeLessThanOrEqual(2)
    expect(Math.abs(at!.height - words!.height)).toBeLessThanOrEqual(3)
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
  // The slide after the title has the longest layout name.
  await page.getByRole('button', { name: 'New slide', exact: true }).click()
  await page.getByRole('button', { name: /^Title and points/ }).click()
  await page.keyboard.press('Escape')
  const bar = page.getByRole('toolbar', { name: 'This slide' })
  await expect(bar.getByRole('button', { name: 'Layout: Title and points' })).toBeVisible()
  for (const width of [1600, 1500, 1460, 1440, 1400, 1366, 1320, 1280, 1240, 1180, 1120, 1100, 1060, 1024, 960, 900, 820, 700, 600, 480, 430, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(async () => {
      const { inner, boxes } = await bar.evaluate((el) => {
        const { left, right, width } = el.getBoundingClientRect()
        return { inner: { left, right, width }, boxes: [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect()).map(({ left, right, top, height }) => ({ left, right, middle: top + height / 2 })) }
      })
      // The layout, five looks, from a page, add, Markdown, again, delete and Present.
      expect(boxes).toHaveLength(12)
      for (const { left, right } of boxes) {
        expect(left).toBeGreaterThanOrEqual(0)
        expect(right, `on a screen of ${width}`).toBeLessThanOrEqual(width)
      }
      const rows = boxes.map(({ middle }) => middle).sort((a, b) => a - b).filter((middle, at, all) => at === 0 || middle - all[at - 1]! > 10).length
      expect(rows, `rows in a bar of ${inner.width} on a screen of ${width}`).toBe(inner.width > 580 ? 1 : 2)
      expect(Math.abs(inner.right - boxes.at(-1)!.right), `Present at the right on a screen of ${width}`).toBeLessThan(2)
    }).toPass({ timeout: 5_000 })
  }
})

test('Undo in a deck as text brings nothing of another deck into it', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/slides', route => route.fulfill({ contentType: 'text/html', body: HTML }))
  await page.goto('/slides', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  for (const name of ['Glazes', 'Kilns']) {
    await page.getByRole('button', { name: 'New deck' }).click()
    await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('list', { name: 'Decks' }).getByRole('button', { name })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Markdown', exact: true }).click()
  const words = page.locator('.cm-content')
  await words.getByText('Kilns').click()
  await page.keyboard.press('End')
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
  await expect(words).not.toContainText('Kilns')
  await page.getByRole('list', { name: 'Decks' }).getByRole('button', { name: 'Glazes' }).click()
  await expect(words).toContainText('Glazes')
  const was = await words.innerText()
  await words.getByText('Glazes').click()
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z')
  expect(await words.innerText()).toBe(was)
  await page.keyboard.type('!')
  await page.keyboard.press('Control+z')
  expect(await words.innerText()).toBe(was)
})
