import { devices, expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openPlan } from './docs-page'

// Drawings made of Mermaid code (round v342, pictures 8 to 10), on the synthetic garden story.

/** Where the frame, the drawing in it and the text stand. */
const places = (page: Page) => page.evaluate(() => {
  const box = (at: Element) => at.getBoundingClientRect()
  const frame = box(document.querySelector('.drawing')!), text = box(document.querySelector('.ProseMirror > p')!)
  const svg = box(document.querySelector('.drawing .drawing-see')!.shadowRoot!.querySelector('svg')!)
  return { left: Math.round(text.left - frame.left), right: Math.round(frame.right - text.right), frame: Math.round(frame.width), above: Math.round(svg.top - frame.top), wide: svg.width > svg.height, inside: svg.left >= frame.left && svg.right <= frame.right, page: document.documentElement.scrollWidth }
})
const colour = (page: Page) => page.evaluate(() => getComputedStyle(document.querySelector('.drawing .drawing-see')!.shadowRoot!.querySelector('.node rect')!).fill)

test.describe('on a computer', () => {
  const { userAgent, isMobile, hasTouch } = devices['Desktop Chrome']
  test.use({ userAgent, isMobile, hasTouch, viewport: { width: 1440, height: 900 } })

  test('mermaid code is a drawing beside the text, and its code opens, changes and closes', async ({ page }) => {
    const { stored, change } = await openPlan(page, 'drawing')
    const frame = page.locator('.drawing')
    await expect(frame.getByText('Dry for a week', { exact: true })).toBeVisible()
    const at = await places(page)
    expect(at.left).toBeGreaterThan(60)
    expect(at).toMatchObject({ right: at.left, above: 24, wide: true, inside: true, page: 1440 })
    await expect(frame.locator('code')).toBeHidden()

    await frame.hover()
    await frame.getByRole('button', { name: 'Edit' }).click()
    await expect(frame.locator('code')).toBeVisible()
    await page.keyboard.press('Enter')
    await page.keyboard.type('  G --> H[Sold')
    await expect(frame.getByRole('status')).toHaveText('Line 9 is not finished, so this is the drawing from before it.')
    // The red bar stands behind the line it names.
    const [mark, number] = await Promise.all([frame.locator('.drawing-mark').boundingBox(), frame.locator('.drawing-numbers span').nth(8).boundingBox()])
    expect(Math.abs(mark!.y - number!.y)).toBeLessThan(2)
    await page.keyboard.type(']')
    await expect(frame.getByText('Sold', { exact: true })).toBeVisible()
    await expect(frame.getByRole('status')).toHaveText('')
    await frame.getByRole('button', { name: 'Done' }).click()
    await expect(frame.locator('code')).toBeHidden()
    await expect.poll(stored).toContain('  F --> G([Shelf])\n  G --> H[Sold]\n```\n')

    // Another device changes the code. This page reads it with its own next change.
    await change('Glaze', 'Paint')
    await page.locator('.ProseMirror > p', { hasText: 'too fast cracks' }).click()
    await page.keyboard.type('Slowly. ')
    await expect(frame.getByText('Paint', { exact: true })).toBeVisible()
    await expect(frame.locator('code')).toBeHidden()
  })

  test('the keys go past a drawing and into it, and never write in code that is out of sight', async ({ page }) => {
    const { stored } = await openPlan(page, 'drawing')
    const frame = page.locator('.drawing')
    await expect(frame.getByText('Shelf', { exact: true })).toBeVisible()
    await page.locator('.ProseMirror > p', { hasText: 'too fast cracks' }).click()
    await expect(async () => {
      await page.keyboard.press('Home')
      await page.waitForTimeout(100)
      expect(await page.evaluate(() => window.getSelection()!.anchorOffset)).toBe(0)
    }).toPass()
    await page.keyboard.press('Backspace')
    await expect(frame).toHaveClass(/ProseMirror-selectednode/)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.type('So: ')
    await expect.poll(stored).toContain('```\n\nSo: A bowl that dries')
    await page.keyboard.press('ArrowUp')
    await expect(frame.locator('code')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(frame.locator('code')).toBeHidden()
  })

  test('a drawing opens larger, follows the night, and prints by day', async ({ page }) => {
    await openPlan(page, 'drawing')
    const frame = page.locator('.drawing')
    await expect(frame.getByText('Shelf', { exact: true })).toBeVisible()
    const day = await colour(page)
    const small = (await frame.locator('.drawing-see').boundingBox())!
    await frame.hover()
    await frame.getByRole('button', { name: 'Larger' }).click()
    const large = page.getByRole('dialog', { name: 'Drawing' })
    expect((await large.locator('.drawing-see').boundingBox())!.width).toBeGreaterThan(small.width * 1.3)
    await page.keyboard.press('Escape')
    await expect(large).toHaveCount(0)

    await page.evaluate(() => document.documentElement.classList.add('night'))
    expect(await colour(page)).not.toBe(day)
    await page.emulateMedia({ media: 'print' })
    expect(await colour(page)).toBe(day)
    await expect(frame.getByRole('button', { name: 'Larger' })).toBeHidden()
  })
})

test('on a phone a drawing goes from top to bottom, and Edit brings its code in sight', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openPlan(page, 'drawing')
  const frame = page.locator('.drawing')
  await expect(frame.getByText('Shelf', { exact: true })).toBeVisible()
  expect(await places(page)).toMatchObject({ left: 4, right: 4, wide: false, inside: true, page: 390 })
  await frame.getByRole('button', { name: 'Edit' }).tap()
  await expect(frame.locator('code')).toBeVisible()
  await expect.poll(async () => {
    const line = (await frame.locator('.drawing-numbers span').last().boundingBox())!
    return line.y > 0 && line.y + line.height < 844
  }).toBe(true)
  await page.keyboard.type('X')
  await expect(frame.getByRole('status')).toContainText('Line 8 is not finished')
})
