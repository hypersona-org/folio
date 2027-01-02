import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'

// Pages in pages with a real mouse and a real finger, on the synthetic story of src/docs/test.

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, isMobile: false })
  test('a page is made in another from the sidebar, a second one is dragged into it, and both stand under its title', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openPlan(page, 'lines')
    const row = (name: string) => page.locator('.page-row', { hasText: name })
    await row('Garden plan for spring').hover()
    await row('Garden plan for spring').getByRole('button', { name: /^New page in/ }).click()
    await page.keyboard.type('Seeds to order')
    await page.keyboard.press('Enter')
    await expect(page.locator('.folio-crumb-open')).toHaveText('Garden plan for spring')

    await row('Shed checklist').dragTo(row('Garden plan for spring'))
    await expect(page.locator('.docs-toast')).toContainText('Moved to Garden plan for spring')
    await page.locator('.folio-crumb-open').click()
    await expect(page.locator('.inside-pages button')).toHaveText(['Seeds to order', 'Shed checklist'])
    // The name of the row does not stand under its buttons, and the page in it starts further in.
    const [out, inside] = await Promise.all(['Garden plan for spring', 'Shed checklist'].map(async name => (await row(name).locator('.folio-nav-name').boundingBox())!.x))
    expect(inside! - out!).toBe(18)
  })

  test('a page dropped beside its target writes nothing in the open page, and a long name under the title ends in dots', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openPlan(page, 'lines')
    const row = (name: string) => page.locator('.page-row', { hasText: name })
    const text = page.locator('.ProseMirror')
    const before = await text.innerText()
    await row('Shed checklist').dragTo(text.locator('p').first())
    await expect(page.locator('.page-row.target')).toHaveCount(0)
    expect(await text.innerText()).toBe(before)
    await expect(page.locator('.docs-toast')).toHaveCount(0)

    await row('Garden plan for spring').hover()
    await row('Garden plan for spring').getByRole('button', { name: /^New page in/ }).click()
    await page.keyboard.type('Everything we still have to order before the first of March, seeds and tools')
    await page.keyboard.press('Enter')
    await page.locator('.folio-crumb-open').click()
    const name = page.locator('.inside-name')
    await expect(name).toHaveCSS('text-overflow', 'ellipsis')
    expect(await name.evaluate(each => each.scrollWidth > each.clientWidth && each.getBoundingClientRect().right < each.parentElement!.getBoundingClientRect().right)).toBe(true)
  })
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true, isMobile: true })
  test('the fold and the plus of a page show in the drawer, and folding does not open the page', async ({ page }) => {
    await openPlan(page, 'lines')
    await page.getByRole('button', { name: 'Pages', exact: true }).click()
    const row = page.locator('.page-row', { hasText: 'Garden plan for spring' })
    await row.getByRole('button', { name: /^New page in/ }).tap()
    await page.keyboard.type('Seeds to order')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Done' }).click()
    // Back leads to the page it is in, and from there to the list.
    const back = page.locator('.docs-phone-back')
    await expect(back).toHaveText('Garden plan for spring')
    await back.tap()
    await expect(page.locator('.page-title')).toHaveText('Garden plan for spring')
    await expect(back).toHaveText('Garden')
    await page.locator('.inside-pages button', { hasText: 'Seeds to order' }).tap()
    await expect(page.locator('.page-title')).toHaveText('Seeds to order')
    await page.getByRole('button', { name: 'Pages', exact: true }).click()
    const inner = page.locator('.page-row', { hasText: 'Seeds to order' })
    await expect(inner).toBeVisible()
    await expect(row.locator('.page-fold')).toHaveCSS('opacity', '1')
    await row.locator('.page-fold').tap()
    await expect(inner).toHaveCount(0)
    await expect(row).toBeVisible()
  })
})
