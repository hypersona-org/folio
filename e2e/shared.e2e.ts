import { expect, test } from '@playwright/test'

// "Shared with you" (rounds v235 and v326) in a real browser: Anna's page, deck and list from src/test/neighbour.ts.
const HTML = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/test/suite.ts"></script></html>'

test('what someone shares opens to look at, cannot be changed, and leaves nothing on this device', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route(url => /^\/(shared)?$/.test(url.pathname), route => route.request().isNavigationRequest() ? route.fulfill({ contentType: 'text/html', body: HTML }) : route.continue())
  const list = page.locator('.shared-with-you')
  // A dev server that starts cold reloads the page once while it prepares the libraries, so the page is opened twice.
  await page.goto('/?shared=on', { waitUntil: 'networkidle' })
  await expect(list.locator('li')).toHaveCount(3, { timeout: 30_000 })
  await page.reload({ waitUntil: 'networkidle' })

  await list.getByText('Allotment, who does what').click()
  const text = page.locator('.ProseMirror')
  await expect(text.getByText('We share the allotment')).toBeVisible({ timeout: 30_000 })
  // A heading in the page looks as it does in Docs, not as the title of the page.
  await expect(text.getByRole('heading', { name: 'What we agreed' })).toHaveCSS('font-size', '26px')
  const before = await text.innerText()
  await text.getByText('We share the allotment').click()
  await page.keyboard.type('mine')
  await page.keyboard.press('Control+/')
  await page.keyboard.press('Enter')
  await text.getByText('Mend the gate').click({ position: { x: 2, y: 8 } })
  await text.locator('td').first().click()
  await page.keyboard.type('mine')
  expect(await text.innerText()).toBe(before)
  await expect(page.locator('.block-grip, .format-bar:visible')).toHaveCount(0)
  await text.getByText('plan of the beds').click()
  expect(page.context().pages()).toHaveLength(1)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(text.getByText('Gloves, twine')).toBeVisible()

  await list.getByText('Allotment season 2027').click()
  await expect(page.locator('.shared-deck li')).toHaveCount(3, { timeout: 30_000 })
  await expect(page.frameLocator('.shared-slide iframe').getByText('Three beds, one new roof')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.frameLocator('.shared-slide iframe').getByText('Pumpkins in bed 3')).toBeVisible()
  await list.getByText('Garden tasks').click()
  await expect(page.locator('.shared-list li')).toHaveCount(4)

  const kept = await page.evaluate(async () => {
    const left = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })]
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name!)
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      for (const store of db.objectStoreNames) {
        for (const what of ['getAll', 'getAllKeys'] as const) {
          left.push(JSON.stringify(await new Promise((resolve) => {
            const all = db.transaction(store).objectStore(store)[what]()
            all.onsuccess = () => resolve(all.result)
          })))
        }
      }
      db.close()
    }
    return left.join(' ')
  })
  // The person's own garden story is kept, so the look inside works.
  expect(kept).toContain('Shed checklist')
  expect(kept).not.toContain('persona-2')
  expect(kept).not.toContain('who does what')

  await page.evaluate(() => {
    (window as unknown as { anna: { shared: { shared: unknown[] } } }).anna.shared.shared = []
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('heading', { name: 'This is no longer shared with you' })).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('the link another person copied of their page opens that page under Shared with you', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route(url => /^\/(shared|docs)?$/.test(url.pathname), route => route.request().isNavigationRequest() ? route.fulfill({ contentType: 'text/html', body: HTML }) : route.continue())
  await page.goto('/?shared=on', { waitUntil: 'networkidle' })
  const theirs = page.locator('.shared-with-you').getByRole('link', { name: 'Allotment, who does what' })
  await expect(theirs).toBeVisible({ timeout: 30_000 })
  const address = (await theirs.getAttribute('href'))!.split('#')[1]!
  await page.goto('about:blank')
  await page.goto(`/docs?shared=on#${address}`)
  await page.waitForURL(url => url.pathname === '/shared')
  expect(new URL(page.url()).hash).toBe(`#${address}`)
  await expect(page.locator('.ProseMirror').getByText('We share the allotment')).toBeVisible({ timeout: 30_000 })
})
