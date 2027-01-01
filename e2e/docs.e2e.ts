import { expect, test } from '@playwright/test'
import { openPlan } from './docs-page'

// THU-1434: another app or an agent writes in the page the person is typing in. The page runs on the synthetic garden
// story of src/docs/test, without a Hypersona; the test plays the other app on it.
test('typing goes on in place while another app changes the page, and a clash shows where the person is', async ({ page }) => {
  test.setTimeout(60_000)
  const { stored, change } = await openPlan(page, 'long')
  const line = page.locator('.ProseMirror p', { hasText: 'Line 14 of' })
  await line.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' First words')
  const top = async () => Math.round((await line.boundingBox())!.y)
  const before = await top()

  await change('Line 2 of', 'New above.\n\nAlso new above.\n\nLine 2 of')
  await page.keyboard.type(' and more, typed on', { delay: 40 })
  await expect.poll(stored).toContain('Line 14 of the notes. First words and more, typed on\n')
  expect(await stored()).toContain('Also new above.')
  await expect(page.locator('.ProseMirror')).toContainText('Also new above.')
  expect(Math.abs(await top() - before)).toBeLessThanOrEqual(1)

  await change('Line 14 of the notes. First words and more, typed on', 'Line 14 says something else.')
  await page.keyboard.type(' mine')
  const add = page.getByRole('button', { name: 'Add the other text' })
  await expect(add).toBeInViewport()
  const uncovered = await page.evaluate(() => {
    const note = document.querySelector('.docs > .note')!
    const { x, y } = note.getBoundingClientRect()
    return note.contains(document.elementFromPoint(x + 20, y + 4))
  })
  expect(uncovered, 'nothing covers the top of the note').toBe(true)
  await expect(line).toContainText('typed on mine')
  expect(Math.abs(await top() - before)).toBeLessThanOrEqual(1)
  await add.click()
  await expect.poll(stored).toContain('typed on mine\n\nLine 14 says something else.\n\nLine 15')
})

for (const [size, viewport] of [['phone', undefined], ['desktop', { width: 1440, height: 900 }]] as const) {
  test(`the line typed on stays above the bars at the bottom (${size})`, async ({ page }) => {
    test.setTimeout(60_000)
    if (viewport !== undefined) await page.setViewportSize(viewport)
    await openPlan(page, 'long')
    await page.locator('.ProseMirror p', { hasText: 'Line 24 of' }).click()
    await page.keyboard.press('End')
    for (let i = 1; i <= 14; i++) {
      await page.keyboard.press('Enter')
      await page.keyboard.type(`More ${i}`)
      const typed = await page.locator('.ProseMirror p', { hasText: `More ${i}` }).boundingBox()
      const bars = await page.locator('.review-bar:visible, .format-bar.phone:visible').evaluateAll(all => all.map(bar => bar.getBoundingClientRect().top))
      expect(bars.length).toBeGreaterThan(0)
      expect(typed!.y + typed!.height, `line ${i}`).toBeLessThanOrEqual(Math.min(...bars))
    }
  })
}

test('what stands at the right of the to-do lines ends on one line', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openPlan(page, 'lines')
  const ends = await page.locator('.ProseMirror .todo-meta').evaluateAll(all => all.map(meta =>
    Math.round([...meta.children].filter(part => !part.matches('button')).at(-1)!.getBoundingClientRect().right)))
  const listed = await page.locator('.linked-todo .todo-list').evaluateAll(all => all.map(list => Math.round(list.getBoundingClientRect().right)))
  expect(ends.length).toBe(4)
  expect(listed.length).toBeGreaterThan(0)
  expect(new Set([...ends, ...listed]).size).toBe(1)
})

test('a linked list opens in the same tab, once the words and the to-do typed just before are stored', async ({ page, context }) => {
  test.setTimeout(60_000)
  await context.route('http://tasks.test/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Folio Tasks</h1>' }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await openPlan(page, 'lines')
  // The stand-in goes with the page: what it had stored when the tab left is kept for the test.
  await page.evaluate(() => window.addEventListener('pagehide', () => {
    const { server, plan } = window as unknown as { server: { body: (iri: string) => string }, plan: string }
    window.sessionStorage.setItem('stored', server.body(plan))
    window.sessionStorage.setItem('left', JSON.stringify(Object.keys(window.localStorage).filter(name => name.startsWith('folio-docs-left:'))))
  }))
  await page.locator('.ProseMirror p', { hasText: 'Clear the gutter' }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Water the beans')
  await page.locator('.linked-list').first().click()
  await expect(page.getByRole('heading', { name: 'Folio Tasks' })).toBeVisible()
  expect(context.pages()).toHaveLength(1)
  await page.goBack()
  await expect(page.locator('.ProseMirror')).toBeVisible()
  const [stored, left] = await page.evaluate(() => [window.sessionStorage.getItem('stored'), window.sessionStorage.getItem('left')])
  expect(stored).toMatch(/- \[ \] \[Water the beans\]\(http/)
  expect(left).toBe('[]')
})

test('the words typed just before the tab goes away are there when it opens again', async ({ page }) => {
  test.setTimeout(60_000)
  await openPlan(page, 'long')
  await page.locator('.ProseMirror p', { hasText: 'Line 1 of' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' Typed just now')
  await page.reload()
  await expect(page.locator('.ProseMirror')).toContainText('Typed just now')
})

test('the note about an added to-do stands above the formatting row of a phone', async ({ page }) => {
  test.setTimeout(60_000)
  await openPlan(page, 'lines')
  await page.locator('.ProseMirror p', { hasText: 'Clear the gutter' }).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Buy twine')
  await page.keyboard.press('Enter')
  const note = page.locator('.docs-toast')
  await expect(note).toContainText('Added')
  const [bottom, top] = await Promise.all([
    note.evaluate(el => el.getBoundingClientRect().bottom),
    page.locator('.format-bar.phone').evaluate(el => el.getBoundingClientRect().top),
  ])
  expect(bottom).toBeLessThanOrEqual(top)
})

for (const [what, size] of [['desktop', { width: 1440, height: 900 }], ['phone', undefined]] as const) {
  test(`a deleted page comes back on Undo, and stays away when the tab closes instead, on a ${what}`, async ({ page }) => {
    test.setTimeout(60_000)
    if (size !== undefined) await page.setViewportSize(size)
    await openPlan(page, 'long')
    const address = page.url()
    const remove = async () => {
      await page.getByRole('button', { name: 'More', exact: true }).filter({ visible: true }).click()
      await page.getByRole('menuitem', { name: 'Delete page' }).click()
      await expect(page.locator('.docs-toast')).toContainText('Deleted “Garden plan for spring”')
    }
    const listed = page.locator('.page-link', { hasText: 'Garden plan for spring' })
    await remove()
    await expect(listed).toHaveCount(0)
    const box = await page.locator('.docs-toast').boundingBox()
    expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.locator('.page-title')).toHaveText('Garden plan for spring')
    await expect(listed).toHaveCount(1)
    await remove()
    await page.goto('about:blank')
    await page.goto(address, { waitUntil: 'networkidle' })
    await expect(page.locator('.page-link').first()).toBeAttached()
    await expect(listed).toHaveCount(0)
    const stored = () => page.evaluate(() => {
      const { server, plan } = window as unknown as { server: { resources: Map<string, unknown> }, plan: string }
      return server.resources.has(plan)
    })
    await expect.poll(stored, { timeout: 15_000 }).toBe(false)
  })
}

for (const [what, size] of [['desktop', { width: 1440, height: 900 }], ['phone', undefined]] as const) {
  test(`a new page opens at once and takes its title, then its words, on a ${what} (THU-1437)`, async ({ page }) => {
    test.setTimeout(60_000)
    if (size !== undefined) await page.setViewportSize(size)
    await openPlan(page, 'long')
    // Ctrl K in the words of a page opens the link field there.
    const leave = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await leave()
    await page.keyboard.press('Control+k')
    await page.getByRole('option', { name: 'New page' }).click()
    const title = page.getByRole('textbox', { name: 'Page title' })
    await expect(title).toBeFocused()
    await page.waitForTimeout(300)
    await page.keyboard.type('A title that is so long that it does not fit on one line of the page, on any screen')
    const [height, line] = await title.evaluate(field => [field.getBoundingClientRect().height, parseFloat(getComputedStyle(field).lineHeight)])
    expect(height).toBeGreaterThan(1.9 * line!)
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/title-${what}.png` })
    await page.keyboard.press('Enter')
    await page.keyboard.type('Its first words')
    await expect(page.locator('.ProseMirror')).toHaveText('Its first words')
    const heading = page.locator('h1.page-title')
    expect(Math.abs((await heading.boundingBox())!.height - height!), 'the title keeps its height').toBeLessThanOrEqual(1)

    await leave()
    await page.keyboard.press('Control+k')
    await page.keyboard.type('Seeds')
    await page.getByRole('option', { name: 'New page “Seeds”' }).click()
    await expect(heading).toHaveText('Seeds')
    await page.waitForTimeout(300)
    await page.keyboard.type('Beans')
    await expect(page.locator('.ProseMirror')).toHaveText('Beans')
    const texts = () => page.evaluate(() => {
      const { server } = window as unknown as { server: { resources: Map<string, { body?: unknown }> } }
      return [...server.resources.values()].map(each => String(each.body))
    })
    await expect.poll(texts).toEqual(expect.arrayContaining([expect.stringMatching(/^---\ntitle: "A title that .*"\n---\nIts first words\n?$/), expect.stringMatching(/^---\ntitle: "Seeds"\n---\nBeans\n?$/)]))
  })
}
