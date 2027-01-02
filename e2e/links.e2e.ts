import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'
import { withKeyboard } from './keyboard'

// Links from one page to another (round v342, screens 2 to 4), on the synthetic garden story with a few more pages.
const WIDE = { width: 1440, height: 900 }
const list = (page: Page) => page.getByRole('listbox', { name: 'Link or mention' })
const choice = (page: Page, name: string) => list(page).getByRole('option', { name })
const chip = (page: Page, name: string) => page.locator('.ProseMirror a', { hasText: name }).locator('.page-chip')
const menu = (page: Page) => page.getByRole('button', { name: 'More', exact: true }).filter({ visible: true })
const title = (page: Page) => page.getByRole('heading', { level: 1 }).filter({ visible: true })

async function atEnd(page: Page) {
  await page.locator('.ProseMirror p', { hasText: 'Plan the beds' }).click({ position: { x: 6, y: 8 } })
  // The editor takes the place of the click a moment later, which would undo an End that came before it.
  await expect(async () => {
    await page.keyboard.press('End')
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => {
      const { anchorNode, anchorOffset } = window.getSelection()!
      return anchorNode?.textContent?.slice(0, anchorOffset)
    })).toMatch(/potatoes\.$/)
  }).toPass()
}

test('a page is linked with @, opens with a click, and Back comes back', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize(WIDE)
  const { stored } = await openPlan(page, 'links')
  await atEnd(page)
  await page.keyboard.type(' Mail me@pa')
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.type(' about @pain')
  await expect(choice(page, 'Paint and colours')).toHaveAttribute('aria-selected', 'true')
  await expect(list(page).getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await page.keyboard.type('today')
  await expect.poll(stored).toMatch(/about \[Paint and colours\]\(http[^)]+\) today/)
  await expect(chip(page, 'Paint and colours')).toHaveAttribute('data-page', '🎨')

  const here = page.url()
  await chip(page, 'Paint and colours').click()
  await expect(title(page)).toHaveText('Paint and colours')
  await page.goBack()
  await expect(title(page)).toHaveText('Garden plan for spring')
  expect(page.url()).toBe(here)
  // What was typed just before the click is kept.
  await expect(page.locator('.ProseMirror')).toContainText('Paint and colours today')
  await page.goForward()
  await expect(title(page)).toHaveText('Paint and colours')
})

test('Ctrl, or Cmd on a Mac, opens a linked page in a new tab and leaves this one as it is', async ({ page, context }) => {
  await page.setViewportSize(WIDE)
  await openPlan(page, 'links')
  await atEnd(page)
  await page.keyboard.type(' @pain')
  await page.keyboard.press('Enter')
  const opened = context.waitForEvent('page')
  await chip(page, 'Paint and colours').click({ modifiers: ['ControlOrMeta'] })
  expect((await opened).url()).toMatch(/#http[^#]+%2Fr%2F\d+$/)
  await expect(title(page)).toHaveText('Garden plan for spring')
})

test('Esc leaves the letters, people are still found, and Link to a page is in the / menu', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize(WIDE)
  const { stored } = await openPlan(page, 'links')
  await atEnd(page)
  await page.keyboard.type(' @')
  await expect(list(page).locator('.format-label')).toHaveText(['Pages', 'People'])
  await expect(list(page)).not.toContainText('Garden plan for spring')
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.type('pa')
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.type(' @jon')
  await choice(page, 'Jonas Willems').click()
  await expect.poll(stored).toMatch(/@pa \[Jonas Willems\]\(http/)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/link to a')
  await page.keyboard.press('Enter')
  await choice(page, 'Packing').click()
  await expect.poll(stored).toMatch(/\n\[Packing\]\(http/)
})

test('Copy link gives the address of the page, and pasted in another page it is that page', async ({ page, context }) => {
  test.setTimeout(60_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize(WIDE)
  const { stored } = await openPlan(page, 'links')
  await page.locator('.page-link', { hasText: 'Seed swap' }).click()
  await expect(title(page)).toHaveText('Seed swap')
  await menu(page).click()
  await page.getByRole('menuitem', { name: 'Copy link' }).click()
  await expect(page.locator('.docs-toast')).toHaveText('Link copied')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe(page.url().replace('?links', ''))

  await page.locator('.page-link', { hasText: 'Garden plan' }).click()
  await atEnd(page)
  await page.keyboard.press('ControlOrMeta+v')
  await expect.poll(stored).toMatch(/\[Seed swap\]\(http[^)#]+\)/)
  // The keys copy this page's link, and not the words that are chosen.
  await page.keyboard.press('ControlOrMeta+Shift+c')
  await expect(page.locator('.docs-toast')).toHaveText('Link copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url().replace('?links', ''))
})

test('a to-do line keeps the link to a page in it', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize(WIDE)
  const { stored } = await openPlan(page, 'links')
  await atEnd(page)
  await page.keyboard.press('Enter')
  await page.keyboard.type('- [ ] Read @pain')
  await page.keyboard.press('Enter')
  await page.keyboard.type('first')
  await page.locator('.ProseMirror p').first().click()
  await expect.poll(stored, { timeout: 15_000 }).toMatch(/\[ \] \[Read\]\((http[^)]+)\) \[Paint and colours\]\(http[^)]+\) \[first\]\(\1\)/)
  await expect(chip(page, 'Paint and colours')).toBeVisible()
  const line = (text: string) => page.locator('.ProseMirror li', { hasText: text })
  const todo = await line('Read').getAttribute('data-todo')

  const remove = async () => {
    await page.locator('.page-link', { hasText: 'Paint and colours' }).click()
    await expect(title(page)).toHaveText('Paint and colours')
    await menu(page).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.locator('.page-link', { hasText: 'Garden plan' }).click()
    await expect(chip(page, 'Paint and colours')).toHaveCount(0)
    await expect(line('Read')).toHaveAttribute('data-todo', todo!)
  }
  // Undo brings the page back, and the link to it.
  await remove()
  await page.locator('.docs-toast, .toast').getByRole('button', { name: 'Undo' }).click()
  await page.locator('.page-link', { hasText: 'Garden plan' }).click()
  await expect(chip(page, 'Paint and colours')).toBeVisible()
  await expect(line('Read')).toHaveAttribute('data-todo', todo!)

  // Without the page its link opens nothing, and a change of the line leaves it as it is.
  await remove()
  await line('Read').getByText('Paint and colours').click()
  await expect(title(page)).toHaveText('Garden plan for spring')
  await expect(page.locator('.link-card')).toHaveCount(0)
  await expect(async () => {
    await page.keyboard.press('End')
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => window.getSelection()!.anchorNode?.textContent)).toMatch(/first$/)
  }).toPass()
  await page.keyboard.type(' now')
  await page.locator('.ProseMirror p').first().click()
  await expect.poll(stored, { timeout: 15_000 }).toMatch(/\[ \] \[Read\]\((http[^)]+)\) \[Paint and colours\]\((?!\1)http[^)]+\) \[first now\]\(\1\)/)
})

test('on a phone the list is as wide as the screen and stands over the keyboard, and the menu is a sheet', async ({ page }) => {
  test.setTimeout(60_000)
  const keyboard = await withKeyboard(page)
  const { stored } = await openPlan(page, 'links')
  const { width, height } = page.viewportSize()!
  await menu(page).tap()
  const sheet = page.getByRole('menu', { name: 'This page' })
  await expect.poll(async () => { const box = await sheet.boundingBox(); return [box!.x, box!.width, Math.round(box!.y + box!.height)] }).toEqual([0, width, height])
  // Nothing of the page lies over the sheet.
  for (const item of await sheet.getByRole('menuitem').all()) await item.tap({ trial: true })
  await page.touchscreen.tap(width / 2, 60)
  await expect(sheet).toHaveCount(0)

  await page.locator('.ProseMirror p', { hasText: 'Plan the beds' }).tap()
  await expect.poll(keyboard.up).toBe(true)
  await page.keyboard.press('End')
  await page.keyboard.type(' @pa')
  await expect(choice(page, 'Packing')).toContainText('in A week in Lisbon')
  const box = (await list(page).boundingBox())!
  expect([box.x, box.width]).toEqual([12, width - 24])
  expect(box.y).toBeGreaterThan(0)
  expect(box.y + box.height).toBeLessThanOrEqual(height - 336)
  await choice(page, 'Packing').tap()
  await expect.poll(stored).toMatch(/\[Packing\]\(http/)
  await chip(page, 'Packing').tap()
  await expect(title(page)).toHaveText('Packing')
})
