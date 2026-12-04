import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { LEGAL, longDate, readLegal } from './documents'
import LegalPage from './LegalPage.vue'
import { legalName } from './path'

const sample = (body: string) =>
  `---\ntitle: "Sample"\nnav: "Sample"\norder: 1\nversion: "0.1"\ndate: 2026-11-22\nstatus: draft\n---\n\n${body}\n`

describe('the legal documents of Folio and Chronicle', () => {
  it('are the three files under legal/, in order', () => {
    expect(LEGAL.map(document => document.slug)).toEqual(['terms', 'privacy', 'providers'])
    for (const document of LEGAL) {
      expect(document.html).toContain(`<h1>${document.title}</h1>`)
      expect(document.html).not.toMatch(/<script| style="/)
      // Plain words: no dash used as punctuation, and no mark left over from an export.
      expect(document.html).not.toMatch(/—|\\\[|&amp;#/)
      expect(document.status).toBe('published')
      // A published text has every open value settled: no [square bracket] is left (legal/README.md).
      expect(document.html, document.slug).not.toContain('[')
    }
  })

  it('never passes HTML from a file through, and links another document by its address', () => {
    const html = readLegal('sample', sample('<script>alert(1)</script> See the [notice](privacy.md) or write to help@example.org.\n\n| A |\n| --- |\n| 1 |')).html
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('<a href="/legal/privacy">notice</a>')
    expect(html).toContain('<a href="mailto:help@example.org">help@example.org</a>')
    expect(html).toContain('<div class="legal-table"><table>')
  })

  it('refuses a file it cannot read', () => {
    expect(() => readLegal('sample', '# No block')).toThrow(/between --- marks/)
    expect(() => readLegal('sample', sample('Text').replace('version: "0.1"\n', ''))).toThrow(/misses the line "version:"/)
    expect(() => readLegal('sample', sample('Text').replace('status: draft', 'status: final'))).toThrow(/draft or published/)
  })

  it('knows which address asks for a document', () => {
    expect(legalName('/legal/terms')).toBe('terms')
    expect(legalName('/legal')).toBe('')
    expect(legalName('/legal/')).toBe('')
    expect(legalName('/')).toBeUndefined()
    expect(legalName('/legalese')).toBeUndefined()
    expect(legalName('/legal/a/b')).toBeUndefined()
    expect(longDate('2026-11-02')).toBe('2 November 2026')
  })
})

describe('the legal page', () => {
  const config = { issuer: 'https://hypersona.example' } as never

  it('shows a document in Folio’s look on a Folio app', async () => {
    const page = mount(LegalPage, { props: { name: 'privacy', part: 'docs', config } })
    await flushPromises()
    expect(page.classes()).toContain('is-folio')
    expect(page.find('.legal-word').text()).toBe('folio')
    expect(page.find('.legal-body h1').text()).toBe('Folio and Chronicle: Privacy Notice')
    expect(page.find('.legal-nav a[aria-current="page"]').text()).toBe('Privacy Notice')
    expect(page.find('.legal-back').text()).toBe('Back to Folio Docs')
    expect(page.find('.legal-note').exists()).toBe(false)
    expect(page.find('.legal-foot a').attributes('href')).toBe('https://hypersona.example/legal/summary')
    expect(document.title).toBe('Privacy Notice · Folio')
  })

  it('shows the same text in Chronicle’s look on Chronicle', () => {
    const page = mount(LegalPage, { props: { name: 'terms', part: 'chronicle' } })
    expect(page.classes()).toContain('is-chronicle')
    expect(page.find('.legal-word').text()).toBe('Chronicle')
    expect(page.find('.legal-body h1').text()).toBe('Folio and Chronicle: Terms of Use')
    expect(page.find('.legal-foot a').exists()).toBe(false)
  })

  it('shows the terms at /legal, and says so for a name that is no document', () => {
    expect(mount(LegalPage, { props: { name: '', part: 'tasks' } }).find('[role="status"]').exists()).toBe(false)
    const page = mount(LegalPage, { props: { name: 'nope', part: 'tasks' } })
    expect(page.find('[role="status"]').text()).toContain('There is no document at this address')
    expect(page.find('.legal-body h1').text()).toBe('Folio and Chronicle: Terms of Use')
  })
})
