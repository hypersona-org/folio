import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

// Folio Docs on the synthetic garden story of src/docs/test, without a Hypersona and without a sign-in.
interface Preview {
  server: { body: (iri: string) => string, change: (iri: string, to: { body: string }) => void }
  plan: string
}

/** Opens the garden plan. `story` is a switch of src/docs/test/preview.ts. Answers what stands in for the server. */
export async function openPlan(page: Page, story: 'long' | 'lines' | 'table' | 'links' | 'drawing') {
  const address = `/docs-test?${story}`
  await page.route(`**${address}`, route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div><script type="module" src="/src/docs/test/preview.ts"></script></html>',
  }))
  // A dev server that starts cold reloads the page once while it prepares the libraries, so the page is opened twice.
  await page.goto(address, { waitUntil: 'networkidle' })
  await expect(page.locator('.ProseMirror')).toBeVisible({ timeout: 20_000 })
  await page.goto('about:blank')
  await page.goto(address, { waitUntil: 'networkidle' })
  await expect(page.locator('.ProseMirror')).toBeVisible()
  return {
    stored: () => page.evaluate(() => {
      const { server, plan } = window as unknown as Preview
      return server.body(plan)
    }),
    /** Another app replaces this text in the stored page. */
    change: (from: string, to: string) => page.evaluate(([from, to]) => {
      const { server, plan } = window as unknown as Preview
      server.change(plan, { body: server.body(plan).replace(from!, to!) })
    }, [from, to]),
  }
}
