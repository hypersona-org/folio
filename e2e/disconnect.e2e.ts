import type { BrowserContext, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// HYP-442: what is not sent yet before a disconnect, with real tabs: the copies on this device, the locks and the
// channel between the tabs are the browser's own. The page is src/test/suite.ts.
const HTML = '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/test/suite.ts"></script></html>'

async function openPart(context: BrowserContext, part: string): Promise<Page> {
  const page = await context.newPage()
  await page.route(`**/${part}`, route => route.fulfill({ contentType: 'text/html', body: HTML }))
  const shown = () => expect(page.locator(`.part-${part} button.persona-switch:visible, .part-${part} .add-bar`).first()).toBeVisible({ timeout: 30_000 })
  // A dev server that starts cold reloads the page once while it prepares the libraries, so the page is opened twice.
  await page.goto(`/${part}`, { waitUntil: 'networkidle' })
  await shown()
  await page.reload({ waitUntil: 'networkidle' })
  await shown()
  return page
}

async function add(page: Page, name: string) {
  await page.locator('.add-bar input').fill(name)
  await page.keyboard.press('Enter')
  await expect(page.getByText(name).first()).toBeVisible()
}

async function disconnect(page: Page) {
  await page.bringToFront()
  await page.locator('button.persona-switch:visible').click()
  await page.getByRole('menuitem', { name: 'Disconnect' }).click()
}

/** Whether the stand-in server of this tab has it. */
const stored = (page: Page, words: string) => page.evaluate(words =>
  [...(window as unknown as { server: { resources: Map<string, { body: unknown }> } }).server.resources.values()].some(each => String(each.body).includes(words)), words)

/** What is left on this device, in every database of the browser. */
const kept = (page: Page) => page.evaluate(async () => {
  const left: string[] = []
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open(name!)
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    for (const store of db.objectStoreNames) {
      const keys = await new Promise<IDBValidKey[]>((resolve) => {
        const all = db.transaction(store).objectStore(store).getAllKeys()
        all.onsuccess = () => resolve(all.result)
      })
      left.push(...keys.map(String))
    }
    db.close()
  }
  return left
})

test.use({ actionTimeout: 10_000, viewport: { width: 1200, height: 750 }, isMobile: false, hasTouch: false })

test('a disconnect names what another open tab could not send, and sends it once there is a network', async ({ context }) => {
  test.setTimeout(90_000)
  const tasks = await openPart(context, 'tasks')
  const docs = await openPart(context, 'docs')
  await context.setOffline(true)
  await tasks.bringToFront()
  await add(tasks, 'Buy bread')
  await disconnect(docs)
  const dialog = docs.getByRole('dialog')
  await expect(dialog).toContainText('1 change isn’t sent yet')
  await expect(dialog.getByRole('listitem')).toHaveText(['Buy breadNew to-do'])
  await dialog.getByRole('button', { name: 'Keep Folio connected' }).click()
  await expect(dialog).toBeHidden()
  await expect(tasks.getByText('Buy bread').first()).toBeVisible()

  await disconnect(docs)
  await expect(dialog).toBeVisible()
  await context.setOffline(false)
  for (const page of [docs, tasks]) await expect(page.locator('.welcome')).toBeVisible()
  expect(await stored(tasks, 'Buy bread')).toBe(true)
  await expect.poll(() => kept(docs)).toEqual([])
})

test('a disconnect names what a closed tab left, and leaves nothing of it on the device', async ({ context }) => {
  test.setTimeout(90_000)
  const tasks = await openPart(context, 'tasks')
  const memories = await openPart(context, 'memories')
  await context.setOffline(true)
  await tasks.bringToFront()
  await add(tasks, 'Buy bread')
  await expect.poll(async () => (await kept(memories)).some(key => key.includes('tx:'))).toBe(true)
  await tasks.close()
  await disconnect(memories)
  const dialog = memories.getByRole('dialog')
  await expect(dialog.getByRole('listitem')).toHaveText(['Buy breadNew to-do'])
  await dialog.getByRole('button', { name: 'Disconnect and lose it' }).click()
  await expect(memories.locator('.welcome')).toBeVisible()
  await expect.poll(() => kept(memories)).toEqual([])
})

test('a disconnect sends the last words of another tab and what a closed tab left, without a question', async ({ context }) => {
  test.setTimeout(90_000)
  const tasks = await openPart(context, 'tasks')
  const docs = await openPart(context, 'docs')
  const slides = await openPart(context, 'slides')
  await context.setOffline(true)
  await tasks.bringToFront()
  await add(tasks, 'Buy bread')
  await expect.poll(async () => (await kept(slides)).some(key => key.includes('tx:'))).toBe(true)
  await tasks.close()
  await context.setOffline(false)
  await docs.bringToFront()
  await docs.getByRole('treeitem', { name: 'Shed checklist' }).or(docs.getByRole('link', { name: 'Shed checklist' })).or(docs.getByRole('button', { name: 'Shed checklist' })).first().click()
  await docs.locator('.ProseMirror').click()
  await docs.keyboard.press('Control+End')
  await docs.keyboard.type(' and the gutter')
  await disconnect(slides)
  await expect(slides.locator('.welcome')).toBeVisible()
  await expect(docs.locator('.welcome')).toBeVisible()
  expect(await stored(docs, 'and the gutter')).toBe(true)
  // The tab of Slides, or that of Docs, sent what nobody had open any more.
  expect(await stored(slides, 'Buy bread') || await stored(docs, 'Buy bread')).toBe(true)
  await expect.poll(() => kept(slides)).toEqual([])
})
