import { describe, expect, it } from 'vitest'
import { FOLIO_PARTS, folioAccess } from '@/suite/parts'
import { SIGNED_OUT } from './content'

const WORDS: Record<string, string> = { read: 'See', create: 'add', modify: 'change', delete: 'delete' }

function said(actions: string[]): string {
  const words = ['read', 'create', 'modify', 'delete'].filter(action => actions.includes(action)).map(action => WORDS[action])
  if (words.length === 1 && words[0] === 'See') return 'See only'
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

describe('the consent card on the signed-out page', () => {
  it('shows what Folio asks for, the same on every part: the actions of each request, and no others', () => {
    const asked = new Set(folioAccess().map(request => said(request.actions)))
    for (const id of FOLIO_PARTS) {
      const shown = new Set(SIGNED_OUT[id].rows.filter(row => row.on).map(row => row.actions))
      expect(shown, id).toEqual(asked)
    }
  })
})
