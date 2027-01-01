import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'

// The menu of a block, toggles and the outline (round v326, screen 1.4), on the synthetic garden story.
test('a toggle is written from the slash menu, folds, and its block is moved, turned and deleted by its grip', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const { stored } = await openPlan(page, 'long')
  await page.locator('.ProseMirror p', { hasText: 'Line 3 of' }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/tog')
  await page.keyboard.press('Enter')
  await page.keyboard.type('What to bring')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Gloves and twine.')
  await expect.poll(stored).toContain('<details>\n<summary>What to bring</summary>\n\nGloves and twine.\n\n</details>\n\nLine 4')

  const toggle = page.locator('.toggle')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(toggle.getByText('Gloves and twine.')).toBeHidden()
  await page.keyboard.type(' in May')
  await expect.poll(stored).toContain('<summary>What to bring in May</summary>')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(toggle.getByText('Gloves and twine.')).toBeVisible()

  await toggle.locator('summary').hover()
  const grip = page.getByRole('button', { name: 'Move or change this block' })
  await grip.click()
  // The bar for words does not come over the menu.
  await expect(page.locator('.format-bar')).toHaveCount(0)
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await expect.poll(stored).toMatch(/<\/details>\n\nLine 3 of/)
  await toggle.locator('summary').hover()
  await grip.click()
  await page.getByRole('menuitem', { name: 'Turn into' }).click()
  await page.getByRole('menuitemradio', { name: 'Callout' }).click()
  await expect.poll(stored).toContain('> [!NOTE]\n>\n> What to bring in May\n>\n> Gloves and twine.\n')
  await page.keyboard.press('Control+/')
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect.poll(stored).not.toContain('What to bring')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(stored).toContain('> What to bring in May')
})
