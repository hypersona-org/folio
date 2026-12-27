import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SUITE } from '@/suite/suite'
import SharePanel from './SharePanel.vue'

// The list under "Shared from Folio" comes from Hypersona each time the panel opens, never from this tab: so it is the
// same after the person left and came back, on another device, and when they confirmed on Hypersona without coming back
// through its link (THU-1179). What Hypersona lists is only what the person confirmed there.
const sharedByMe = vi.fn()
vi.mock('@/session', () => ({ clientFor: () => ({ sharedByMe }) }))

const page = 'https://app.hypersona.test/p/1/r/page'

function open() {
  const suite = { config: { issuer: 'https://app.hypersona.test' }, session: {}, persona: { id: '1' } }
  return mount(SharePanel, {
    props: { title: 'Seed order', what: 'this page', thing: { item: page } },
    global: { provide: { [SUITE as symbol]: suite } },
  })
}

describe('Shared from Folio', () => {
  beforeEach(() => {
    sessionStorage.clear()
    sharedByMe.mockReset()
  })

  it('reads the list from Hypersona on a fresh tab with nothing kept, as after coming back or on another device', async () => {
    sharedByMe.mockResolvedValue([
      { to: { handle: 'sam' }, things: [{ scope: 'item', item: page, rights: ['look', 'change'] }] },
      { things: [{ scope: 'item', item: page, rights: ['look'] }] },
    ])
    const panel = open()
    await flushPromises()
    const rows = panel.findAll('.share-started li')
    expect(rows.map(row => row.find('.share-who').text())).toEqual(['@sam', 'Shared with someone else See who in Hypersona'])
    expect(rows[0].find('.share-can').text()).toBe('Can change')
    expect(rows[1].find('a').attributes('href')).toBe('https://app.hypersona.test/admin/shared')
  })

  it('shows no list while nothing was confirmed, as when the person left Hypersona before confirming', async () => {
    sharedByMe.mockResolvedValue([])
    const panel = open()
    await flushPromises()
    expect(panel.find('.share-started').exists()).toBe(false)
  })
})
