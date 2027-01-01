import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LwsError } from '@hypersona-org/sdk'
import { SUITE } from '@/suite/suite'
import SharePanel from './SharePanel.vue'
import ShareButton from './ShareButton.vue'

// The list under "Shared from Folio" comes from Hypersona each time the panel opens, never from this tab: so it is the
// same after the person left and came back, on another device, and when they confirmed on Hypersona without coming back
// through its link (THU-1179). What Hypersona lists is only what the person confirmed there.
const sharedByMe = vi.fn()
const share = vi.fn()
vi.mock('@/session', () => ({ clientFor: () => ({ sharedByMe, share }) }))
const findHandle = vi.fn()
vi.mock('@hypersona-org/sdk', async importOriginal => ({ ...await importOriginal<object>(), findHandle: (...args: unknown[]) => findHandle(...args) }))

const page = 'https://app.hypersona.test/p/1/r/page'
const suite = { config: { issuer: 'https://app.hypersona.test' }, session: {}, persona: { id: '1' }, lost: false }

function open() {
  return mount(SharePanel, {
    props: { title: 'Seed order', what: 'this page', thing: { item: page } },
    global: { provide: { [SUITE as symbol]: suite } },
  })
}

async function type(panel: ReturnType<typeof open>, text: string) {
  await panel.find('input').setValue(text)
  await vi.advanceTimersByTimeAsync(350)
  await flushPromises()
}

beforeEach(() => {
  sessionStorage.clear()
  sharedByMe.mockReset().mockResolvedValue({ permission: false, shared: [], more: false })
  share.mockReset()
  findHandle.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Shared from Folio', () => {
  it('reads the list from Hypersona on a fresh tab with nothing kept, as after coming back or on another device', async () => {
    sharedByMe.mockResolvedValue({
      permission: false,
      shared: [
        { to: { handle: 'sam' }, state: 'accepted', things: [{ scope: 'item', item: page, rights: ['look', 'change'] }] },
        { state: 'waiting', things: [{ scope: 'item', item: page, rights: ['look'] }] },
      ],
      more: false,
    })
    const panel = open()
    await flushPromises()
    const rows = panel.findAll('.share-started li')
    expect(rows.map(row => row.find('.share-who').text())).toEqual(['@sam', 'Shared with someone else See who in Hypersona'])
    expect(rows.map(row => row.find('.share-can').text())).toEqual(['Can change', 'Can look'])
    expect(rows[1]!.find('a').attributes('href')).toBe('https://app.hypersona.test/admin/shared')
  })

  it('shows no list while nothing was confirmed, as when the person left Hypersona before confirming', async () => {
    const panel = open()
    await flushPromises()
    expect(panel.find('.share-started').exists()).toBe(false)
  })

  it('works without the list when Hypersona does not answer it', async () => {
    sharedByMe.mockRejectedValue(new Error('offline'))
    const panel = open()
    await flushPromises()
    expect(panel.find('.share-started').exists()).toBe(false)
    expect(panel.find('input').exists()).toBe(true)
  })
})

describe('Share panel', () => {
  it('says who is on Hypersona, offers looking only, and sends the person to confirm from where they are', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, origin: 'https://folio.test', pathname: '/docs', assign })
    findHandle.mockResolvedValue({ handle: '@sam', subject: 'acct:sam@hypersona.test' })
    share.mockResolvedValue({ approval: 'https://app.hypersona.test/admin/share-requests/v1' })
    const panel = open()
    expect(panel.find('.share-go').attributes('disabled')).toBeDefined()
    await type(panel, '@sam')
    expect(panel.find('.share-found').text()).toContain('@sam is on Hypersona')
    // Hypersona offers looking only for now, so there is no choice to make.
    expect(panel.find('select').exists()).toBe(false)
    expect(panel.find('.share-rights').text()).toBe('Can look')
    await panel.find('form').trigger('submit')
    await flushPromises()
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ things: [{ item: page }], to: 'acct:sam@hypersona.test', change: false, returnTo: 'https://folio.test/' }))
    expect(JSON.parse(sessionStorage.getItem('folio.share')!)).toMatchObject({ to: '@sam', place: `/docs#${encodeURIComponent(page)}` })
    expect(assign).toHaveBeenCalledWith('https://app.hypersona.test/admin/share-requests/v1')
  })

  it('says when no one uses the handle', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    findHandle.mockResolvedValue(undefined)
    const panel = open()
    await type(panel, 'nobody')
    expect(panel.find('.share-missing').text()).toBe('No one uses @nobody. Check the spelling with them.')
    await type(panel, '')
    expect(panel.find('.share-missing').exists()).toBe(false)
  })

  it('lets the person share with the handle they typed when it could not be looked up, even unchecked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, origin: 'https://folio.test', assign })
    findHandle.mockRejectedValue(new TypeError('Failed to fetch'))
    share.mockResolvedValue({ approval: 'https://app.hypersona.test/admin/share-requests/v2' })
    const panel = open()
    await type(panel, '@sam')
    expect(panel.find('.share-unchecked').text()).toBe('Folio could not check @sam. You can still share, so check the spelling.')
    expect(panel.find('.share-go').attributes('disabled')).toBeUndefined()
    await panel.find('form').trigger('submit')
    await flushPromises()
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ to: '@sam', change: false }))
    expect(assign).toHaveBeenCalledWith('https://app.hypersona.test/admin/share-requests/v2')
  })

  it('forgets the person found for an earlier name as soon as the name changes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    findHandle.mockResolvedValue({ handle: '@sam', subject: 'acct:sam@hypersona.test' })
    const panel = open()
    await type(panel, 'sam')
    expect(panel.find('.share-go').attributes('disabled')).toBeUndefined()
    await panel.find('input').setValue('samantha')
    expect(panel.find('.share-go').attributes('disabled')).toBeDefined()
    expect(panel.find('.share-found').exists()).toBe(false)
    await panel.find('form').trigger('submit')
    expect(share).not.toHaveBeenCalled()
  })

  it('says when Hypersona refuses the share', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    findHandle.mockResolvedValue({ handle: '@sam', subject: 'acct:sam@hypersona.test' })
    const panel = open()
    await type(panel, 'sam2')
    share.mockRejectedValue(new LwsError({ status: 429, retryAfter: 60 } as never))
    await panel.find('form').trigger('submit')
    await flushPromises()
    expect(panel.find('[role=alert]').text()).toBe('You started several shares in a short time. Try again in a minute.')
    expect(panel.find('.share-go').attributes('disabled')).toBeUndefined()
  })
})

describe('Share button', () => {
  it('stays disabled without a thing to share, and opens a bottom sheet on a phone', async () => {
    const none = mount(ShareButton, { props: { title: 'Board', what: 'this view' }, global: { provide: { [SUITE as symbol]: suite } } })
    expect(none.find('button').attributes('disabled')).toBeDefined()
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 899px)', media: query, addEventListener: () => undefined, removeEventListener: () => undefined }))
    const button = mount(ShareButton, { props: { title: 'Seed order', what: 'this page', thing: { item: page } }, global: { provide: { [SUITE as symbol]: suite } }, attachTo: document.body })
    await button.find('button').trigger('click')
    await flushPromises()
    expect(document.body.querySelector('.share-panel.phone')).not.toBeNull()
    button.unmount()
    none.unmount()
  })
})
