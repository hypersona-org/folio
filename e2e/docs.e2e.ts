import { expect, test } from '@playwright/test'

// THU-1434: another app or an agent writes in the page the person is typing in. The page runs on the synthetic garden
// story of src/docs/test, without a Hypersona; the test plays the other app on it.
interface Preview {
  server: { body: (iri: string) => string, change: (iri: string, to: { body: string }) => void }
  plan: string
}

test('typing goes on in place while another app changes the page, and a clash shows where the person is', async ({ page }) => {
  test.setTimeout(60_000)
  await page.route('**/docs-test?long', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/docs/test/preview.ts"></script></html>',
  }))
  // A dev server that starts cold reloads the page once while it prepares the libraries, so the page is opened twice.
  await page.goto('/docs-test?long', { waitUntil: 'networkidle' })
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 20_000 })
  await page.goto('about:blank')
  await page.goto('/docs-test?long', { waitUntil: 'networkidle' })
  const stored = () => page.evaluate(() => {
    const { server, plan } = window as unknown as Preview
    return server.body(plan)
  })
  const change = (from: string, to: string) => page.evaluate(([from, to]) => {
    const { server, plan } = window as unknown as Preview
    server.change(plan, { body: server.body(plan).replace(from!, to!) })
  }, [from, to])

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
