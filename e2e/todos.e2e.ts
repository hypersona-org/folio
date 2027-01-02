import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { withKeyboard } from './keyboard'

// To-dos on a phone with its keyboard (round v336, screens 7 and 8), on the synthetic story of src/test/suite.ts.
const HTML = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/test/suite.ts"></script></html>'
const KEYBOARD = 336
const edge = (page: Page, selector: string, side: 'top' | 'bottom') => page.locator(selector).evaluate((el, side) => Math.round(el.getBoundingClientRect()[side]), side)

async function openTodos(page: Page) {
  test.setTimeout(60_000)
  const keyboard = await withKeyboard(page)
  await page.route('**/tasks', route => route.fulfill({ contentType: 'text/html', body: HTML }))
  await page.goto('/tasks', { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  return { keyboard, shown: page.viewportSize()!.height - KEYBOARD }
}

test('a new to-do gets its day and its list in the bar, which stands on the keyboard', async ({ page }) => {
  const { keyboard, shown } = await openTodos(page)
  const pill = page.locator('.typing-pill')
  const name = page.getByRole('textbox', { name: 'Add a to-do' })
  await name.tap()
  await expect.poll(keyboard.up).toBe(true)
  await expect.poll(() => edge(page, '.typing-pill', 'bottom')).toBe(shown - 8)
  await page.keyboard.type('Call the printer')
  const tomorrow = pill.getByRole('button', { name: 'Tomorrow' })
  await tomorrow.tap()
  await expect(tomorrow).toHaveAttribute('aria-pressed', 'true')
  await expect(name).toBeFocused()

  await pill.getByRole('button', { name: 'List: Inbox' }).tap()
  await expect.poll(keyboard.up).toBe(false)
  expect(await edge(page, '.typing-pill', 'bottom')).toBe(shown - 8)
  await page.locator('.typing-panel').getByRole('radio', { name: 'Garden tasks' }).tap()
  await expect(name).toBeFocused()
  await expect.poll(keyboard.up).toBe(true)
  await page.keyboard.press('Enter')
  await expect(name).toHaveValue('')
  await expect(page.getByText('Call the printer').first()).toBeVisible()

  // A day far away leaves room for the list, also on the narrowest phones.
  await pill.getByLabel('Another day').fill('2028-09-29')
  await expect(pill).toContainText('2028')
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: page.viewportSize()!.height })
    await expect.poll(() => pill.evaluate((el) => {
      const [bar, list] = [el, el.lastElementChild!].map(each => each.getBoundingClientRect())
      return bar!.right - list!.right >= 0 && list!.width >= 60
    }), `at ${width} wide`).toBe(true)
  }

  // A tap beside the field ends it, and the bar goes with the keyboard.
  await page.getByRole('heading', { name: 'To-dos' }).first().tap()
  await expect(pill).toHaveCount(0)
})

test('the note of a to-do is written above the keyboard, with only what it is about beside it', async ({ page }) => {
  const { keyboard, shown } = await openTodos(page)
  await page.getByText('Order seed potatoes').first().tap()
  const sheet = page.getByRole('dialog', { name: 'To-do' })
  const state = sheet.getByRole('group', { name: 'State' })
  await expect(state).toBeVisible()
  const note = sheet.getByRole('textbox', { name: 'Note' })
  await note.tap()
  await expect.poll(keyboard.up).toBe(true)
  await page.keyboard.type('Ask for the early ones')
  await expect.poll(() => edge(page, '.detail', 'bottom')).toBe(shown)
  expect(await edge(page, '.detail-note', 'bottom')).toBeLessThanOrEqual(shown)
  await expect(state).toBeHidden()
  const bold = sheet.getByRole('button', { name: 'Bold' })
  await expect(bold).toBeHidden()
  await page.keyboard.press('Shift+Home')
  await expect(bold).toBeVisible()
  await bold.tap()
  await expect(note.locator('strong')).toHaveText('Ask for the early ones')

  // A tap on what the to-do is about ends the writing and changes nothing; Done does the same.
  const list = sheet.locator('.detail-select')
  await list.tap()
  await expect(state).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await note.tap()
  await expect(state).toBeHidden()
  await sheet.getByRole('button', { name: 'Done', exact: true }).tap()
  await expect(state).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Close' })).toBeVisible()
  await expect(note.locator('strong')).toHaveText('Ask for the early ones')
})

test('a step is typed above the keyboard, with everything of the to-do still there', async ({ page }) => {
  const { shown } = await openTodos(page)
  await page.getByText('Order seed potatoes').first().tap()
  const step = page.getByRole('textbox', { name: 'Add a step' })
  await step.tap()
  await expect.poll(() => edge(page, '.detail', 'bottom')).toBe(shown)
  await expect.poll(async () => await step.evaluate(el => el.getBoundingClientRect().bottom) <= shown).toBe(true)
  await page.keyboard.type('Look up the kinds')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Done: Look up the kinds' })).toBeVisible()
})
