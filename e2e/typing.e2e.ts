import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'
import { withKeyboard } from './keyboard'

// The bar above the keyboard of a phone (round v336), on the synthetic garden story.
const line = (page: Page, words: string) => page.locator('.ProseMirror p', { hasText: words })
const key = (page: Page, name: string) => page.locator('.typing-pill').getByRole('button', { name, exact: true })
const tile = (page: Page, name: string) => page.locator('.typing-panel').getByRole('button', { name, exact: true })
const top = (page: Page) => page.locator('.typing-pill').evaluate(el => Math.round(el.getBoundingClientRect().bottom))

test('the bar stands on the keyboard, and Aa takes the place of the keyboard without moving anything', async ({ page }) => {
  test.setTimeout(60_000)
  const keyboard = await withKeyboard(page)
  const { stored } = await openPlan(page, 'long')
  await line(page, 'Line 2 of').tap()
  await expect.poll(keyboard.up).toBe(true)
  const height = page.viewportSize()!.height
  await expect.poll(() => top(page)).toBe(height - 336 - 8)

  await key(page, 'Text style').tap()
  await expect(tile(page, 'Text')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(keyboard.up).toBe(false)
  expect(await top(page)).toBe(height - 336 - 8)
  await expect(page.locator('.held-caret')).toBeVisible()

  // Moving goes on and on; the panel stays.
  await tile(page, 'Down').tap()
  await tile(page, 'Down').tap()
  await expect.poll(stored).toMatch(/Line 4 of[^\n]*\n\nLine 2 of/)
  await key(page, 'Undo').tap()
  await key(page, 'Undo').tap()
  await expect.poll(stored).toMatch(/Line 2 of[^\n]*\n\nLine 3 of/)

  // A kind is done in one tap: the keyboard is back, and the typing goes on where it was.
  await page.keyboard.press('End')
  await tile(page, 'Heading').tap()
  await expect(page.locator('.typing-panel')).toHaveCount(0)
  await expect(page.locator('.held-caret')).toHaveCount(0)
  await expect.poll(keyboard.up).toBe(true)
  await expect(page.locator('.ProseMirror')).toBeFocused()
  await page.keyboard.type('X')
  await expect.poll(stored).toMatch(/## [^\n]*X[^\n]*\n\nLine 3 of/)
  expect(await top(page)).toBe(height - 336 - 8)

  // Every key is in the bar on the narrowest phones too.
  for (const width of [344, 320]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.locator('.typing-pill').evaluate(el => el.getBoundingClientRect().right - el.lastElementChild!.getBoundingClientRect().right), `at ${width} wide`).toBeGreaterThanOrEqual(0)
  }
})

test('Plus puts a block under the line, and a deleted block comes back from the note above the bar', async ({ page }) => {
  test.setTimeout(60_000)
  await withKeyboard(page)
  const { stored } = await openPlan(page, 'long')
  await line(page, 'Line 2 of').tap()
  await key(page, 'Add').tap()
  await tile(page, 'Callout').tap()
  await page.keyboard.type('Bring gloves')
  await expect.poll(stored).toMatch(/Line 2 of[^\n]*\n\n> \[!NOTE\]\n>\n> Bring gloves\n\nLine 3 of/)
  await key(page, 'Text style').tap()
  await tile(page, 'Delete').tap()
  await expect.poll(stored).not.toContain('Bring gloves')
  const note = page.locator('.docs-toast')
  await expect(note).toContainText('Deleted this block')
  await expect.poll(async () => await note.evaluate(el => el.getBoundingClientRect().bottom) <= await page.locator('.typing-pill').evaluate(el => el.getBoundingClientRect().top)).toBe(true)
  await note.getByRole('button', { name: 'Undo' }).tap()
  await expect.poll(stored).toContain('Bring gloves')
})

test('a line low on the page comes above the bar, with the keyboard and with a panel', async ({ page }) => {
  test.setTimeout(60_000)
  await withKeyboard(page)
  await openPlan(page, 'long')
  const last = page.locator('.ProseMirror p').last()
  await last.tap()
  const clear = async () => await last.evaluate(el => el.getBoundingClientRect().bottom) <= await page.locator('.typing-pill').evaluate(el => el.getBoundingClientRect().top)
  await expect.poll(clear).toBe(true)
  await key(page, 'Add').tap()
  await expect(page.locator('.typing-panel')).toBeVisible()
  await expect.poll(clear).toBe(true)
})

test('the chosen words get a link typed in the bar, and a tap in the text closes a panel', async ({ page }) => {
  test.setTimeout(60_000)
  const keyboard = await withKeyboard(page)
  const { stored } = await openPlan(page, 'long')
  await line(page, 'Line 2 of').tap()
  await page.keyboard.press('Home')
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight')
  await key(page, 'Link').tap()
  await expect(page.locator('.held-words')).toHaveText('Line 2')
  await page.keyboard.type('openstudio.example')
  await page.keyboard.press('Enter')
  await expect.poll(stored).toContain('[Line 2](https://openstudio.example/) of')
  // The bar knows the link at once, with its address.
  await expect(key(page, 'Link')).toHaveAttribute('aria-pressed', 'true')
  await key(page, 'Link').tap()
  await expect(page.getByRole('textbox', { name: 'Link address' })).toHaveValue('https://openstudio.example/')
  await key(page, 'Back to the page').tap()
  await expect(page.locator('.held-words')).toHaveCount(0)
  await page.locator('.typing-chip').tap()
  await expect(page.locator('.typing-panel')).toBeVisible()
  await line(page, 'Line 1 of').tap()
  await expect(page.locator('.typing-panel')).toHaveCount(0)
  await expect.poll(keyboard.up).toBe(true)
  await page.getByRole('button', { name: 'Done' }).tap()
  await expect(page.locator('.typing-pill')).toHaveCount(0)
})

test('a person from Plus is picked above the keyboard and stands where the caret was', async ({ page }) => {
  test.setTimeout(60_000)
  const keyboard = await withKeyboard(page)
  const { stored } = await openPlan(page, 'lines')
  await page.locator('.ProseMirror p').first().tap()
  await page.keyboard.press('End')
  await key(page, 'Add').tap()
  await tile(page, 'Person').tap()
  const picker = page.getByRole('dialog', { name: 'Mention a person' })
  await expect(picker).toBeVisible()
  await expect.poll(keyboard.up).toBe(true)
  await expect.poll(() => picker.evaluate(el => el.getBoundingClientRect().bottom <= window.visualViewport!.height && el.getBoundingClientRect().top >= 0)).toBe(true)
  await picker.getByRole('listitem').first().getByRole('button').tap()
  await expect(picker).toHaveCount(0)
  await expect(page.locator('.ProseMirror')).toBeFocused()
  await expect.poll(stored).toMatch(/\[Anna[^\]]*\]\(http/)
})

// Slides: on the slide itself, and the deck as text (screens 9 and 10).
const SLIDES = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/test/suite.ts"></script></html>'
async function newDeck(page: Page) {
  await page.route('**/slides', route => route.fulfill({ contentType: 'text/html', body: SLIDES }))
  await page.goto('/slides', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'New slides' }).tap()
  await expect(page.locator('.stage-field')).toBeFocused()
  await page.keyboard.type('Open studio day')
}

test('a slide is typed on itself above the keyboard, with a new slide, a list and an undo in the bar', async ({ page }) => {
  test.setTimeout(60_000)
  const keyboard = await withKeyboard(page)
  await newDeck(page)
  const height = page.viewportSize()!.height
  await expect.poll(keyboard.up).toBe(true)
  await expect.poll(() => top(page)).toBe(height - 336 - 8)
  await expect(page.getByRole('button', { name: 'Present' })).toHaveCount(0)

  await key(page, 'New slide').tap()
  const field = page.locator('.stage-field')
  await expect(field).toHaveValue('New slide')
  await expect(field).toBeFocused()
  await page.keyboard.type('What is ready')
  const drawn = page.locator('.stage-box iframe').contentFrame()
  await expect(drawn.locator('h2')).toContainText('What is ready')
  await key(page, 'Undo').tap()
  await expect(field).toHaveValue('New slide')
  await key(page, 'Undo').tap()
  await expect(field).toHaveValue('Open studio day')
  await expect(field).toBeFocused()
  expect(await field.evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)

  await page.getByRole('button', { name: 'Done' }).tap()
  await expect(page.locator('.typing-pill')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Present' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Slide \d: / })).toHaveCount(1)
})

test('Undo on a slide takes back nothing of another slide', async ({ page }) => {
  test.setTimeout(60_000)
  await withKeyboard(page)
  await newDeck(page)
  await key(page, 'New slide').tap()
  await expect(page.locator('.stage-field')).toHaveValue('New slide')
  await page.keyboard.type('What is ready')
  await page.getByRole('button', { name: 'Done' }).tap()
  await page.getByRole('button', { name: /^Slide 1: / }).tap()
  const drawn = page.locator('.stage-box iframe').contentFrame()
  await expect(drawn.locator('h1')).toContainText('Open studio day')
  await drawn.locator('h1').tap({ force: true })
  await expect(page.locator('.stage-field')).toHaveValue('Open studio day')
  await expect(key(page, 'Undo')).toHaveAttribute('aria-disabled', 'true')
})

test('a deck as text keeps its slide in sight, and the line typed on between the slide and the bar', async ({ page }) => {
  test.setTimeout(60_000)
  await withKeyboard(page)
  await newDeck(page)
  for (const title of ['Pots', 'Glazes', 'Kiln']) {
    await key(page, 'New slide').tap()
    await expect(page.locator('.stage-field')).toHaveValue('New slide')
    await page.keyboard.type(title)
  }
  await page.getByRole('button', { name: 'Done' }).tap()
  await page.getByRole('button', { name: 'Markdown' }).tap()
  const strip = page.locator('.preview-strip')
  const row = (words: string) => page.locator('.cm-line', { hasText: words })
  const between = (words: string) => async () => {
    const [line, above, below] = await Promise.all([row(words), strip, page.locator('.typing-pill')].map(each => each.boundingBox()))
    return line!.y >= above!.y + above!.height && line!.y + line!.height <= below!.y
  }
  // The last line stands behind where the keyboard comes.
  await row('Kiln').tap()
  await expect(strip).toContainText('Slide 4 of 4')
  await expect.poll(between('Kiln')).toBe(true)
  await page.keyboard.press('End')
  await key(page, 'New slide').tap()
  await page.keyboard.type('Clay')
  const lines = await page.locator('.cm-line').count()
  await page.keyboard.press('Enter')
  // On Android the editor waits a moment for the keyboard before it takes Enter.
  await expect(page.locator('.cm-line')).toHaveCount(lines + 1)
  await page.keyboard.type('By hand')
  await key(page, 'List').tap()
  await expect(row('By hand')).toHaveText('- By hand')
  await expect(strip).toContainText('Slide 5 of 5')
  await expect.poll(between('By hand')).toBe(true)
  await key(page, 'Undo').tap()
  await expect(row('By hand')).toHaveText('By hand')
  // Up again, where the slide would cover the line.
  for (let i = 0; i < 17; i++) await page.keyboard.press('ArrowUp')
  await expect(strip).toContainText('Slide 1 of 5')
  await expect.poll(between('Open studio day')).toBe(true)
  await page.getByRole('button', { name: 'Done' }).tap()
  await expect(page.locator('.typing-pill')).toHaveCount(0)
})
