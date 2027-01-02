import { devices, expect, test } from '@playwright/test'
import { openPlan } from './docs-page'

// Wide tables (round v342, pictures 1 and 7), on the synthetic garden story.

/** Where the first table stands, where the text stands, and how much of the table is out of sight. */
const places = () => {
  const box = (at: string) => document.querySelector(at)!.getBoundingClientRect()
  const table = box('.milkdown-table-block'), text = box('.ProseMirror > p'), cell = document.querySelector('.milkdown-table-block .table-wrapper')!
  const date = [...document.querySelectorAll('.milkdown-table-block td')].find(td => td.textContent === '18 June')!.querySelector('p')!
  return {
    left: Math.round(text.left - table.left),
    right: Math.round(table.right - text.right),
    table: Math.round(table.width),
    hidden: cell.scrollWidth - cell.clientWidth,
    lines: Math.round(date.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(date).lineHeight)),
    page: document.documentElement.scrollWidth,
  }
}

test('a wide table uses the free space beside the text, and Tab in its last cell adds a row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { stored } = await openPlan(page, 'table')
  await expect(page.locator('.milkdown-table-block')).toBeVisible()
  await expect.poll(() => page.evaluate(places)).toEqual({ left: 145, right: 145, table: 1010, hidden: 0, lines: 1, page: 1440 })

  await page.locator('.milkdown-table-block td', { hasText: 'Measures again' }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Tab')
  await page.keyboard.type('3')
  await expect.poll(stored).toContain('cabinets stand. |\n| 3 | | | | | | | |\n')
})

test.describe('on a computer', () => {
  // The editor takes typing in another way where the browser says it is a phone.
  const { userAgent, isMobile, hasTouch } = devices['Desktop Chrome']
  test.use({ userAgent, isMobile, hasTouch })

  test('a space typed at the end of a few words in a cell is stored as a space', async ({ page }) => {
    const { stored } = await openPlan(page, 'table')
    await page.locator('.milkdown-table-block td', { hasText: '1 day' }).click()
    await page.keyboard.press('End')
    for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace')
    await page.keyboard.type('12 ')
    await page.keyboard.press('Tab')
    await expect.poll(stored).toMatch(/\| 18 June \| 12\s*\| Measures/)
    expect(await stored()).not.toContain('\u00A0')
  })
})

test('Tab with the last column chosen adds a row to type in', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { stored } = await openPlan(page, 'table')
  await page.locator('.milkdown-table-block td', { hasText: 'Measures again' }).hover()
  await page.locator('.milkdown-table-block [data-role=col-drag-handle]').click()
  await expect(page.locator('.milkdown-table-block .selectedCell')).toHaveCount(3)
  await page.keyboard.press('Tab')
  await page.keyboard.type('3')
  await expect.poll(stored).toContain('cabinets stand. |\n| 3 | | | | | | | |\n')
})

test('on a phone a wide table scrolls from edge to edge, and the page does not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPlan(page, 'table')
  await expect(page.locator('.milkdown-table-block')).toBeVisible()
  const { hidden, ...rest } = await page.evaluate(places)
  expect(rest).toEqual({ left: 20, right: 20, table: 390, lines: 1, page: 390 })
  expect(hidden).toBeGreaterThan(200)
})

test('the first press in a cell puts the caret there, and a drag over cells still chooses them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const { stored } = await openPlan(page, 'table')
  const cell = (text: string) => page.locator('.milkdown-table-block td', { hasText: text })
  await cell('Steen Atelier').click()
  await page.keyboard.type('!')
  await expect.poll(async () => /\| ([^|]*![^|]*) \|/.exec(await stored())?.[1]?.replace('!', '')).toBe('Steen Atelier')
  const [from, to] = [(await cell('Kitchen cabinets').boundingBox())!, (await cell('14 April').boundingBox())!]
  await page.mouse.move(from.x + 20, from.y + 14)
  await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y + 14, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('.milkdown-table-block .selectedCell')).toHaveCount(6)
})
