import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Icon from './Icon.vue'
import { ICONS, iconMarkup } from './icons'

const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter(file => /\.(vue|ts)$/.test(file) && !/\.test\.ts$/.test(file) && !file.startsWith('test/'))
  .map(file => ({ file: file.replaceAll('\\', '/'), text: readFileSync(join('src', file), 'utf8') }))
const except = (...names: string[]) => files.filter(({ file }) => !names.includes(file))

describe('the one icon set', () => {
  it('draws an icon on one grid with one line, in the colour of the text, and says nothing to a screen reader', () => {
    const icon = mount(Icon, { props: { name: 'calendar' } })
    expect(icon.attributes()).toMatchObject({ 'width': '16', 'height': '16', 'viewBox': '0 0 24 24', 'fill': 'none', 'stroke': 'currentColor', 'stroke-width': '2', 'aria-hidden': 'true' })
    expect(icon.findAll('path').map(path => path.attributes('d'))).toEqual([...ICONS.calendar])
    expect(mount(Icon, { props: { name: 'play', size: 20, solid: true } }).attributes()).toMatchObject({ width: '20', fill: 'currentColor' })
  })

  it('draws the same icon where Vue does not draw', () => {
    const box = document.createElement('div')
    box.innerHTML = iconMarkup('grip', 14)
    expect(box.querySelectorAll('path')).toHaveLength(ICONS.grip.length)
    expect(box.firstElementChild!.getAttribute('width')).toBe('14')
  })

  it('is followed by its new name when the name changes', async () => {
    const icon = mount(Icon, { props: { name: 'sun' } })
    await icon.setProps({ name: 'moon' })
    expect(icon.findAll('path').map(path => path.attributes('d'))).toEqual([...ICONS.moon])
  })

  it('is the only place that draws icons', () => {
    // The logos of Folio, Chronicle and Hypersona, and the assistants' mark.
    const marks = except('components/Icon.vue', 'components/icons.ts', 'suite/AgentMark.vue', 'suite/FolioMark.vue', 'signed-out/SignedOut.vue', 'legal/LegalPage.vue', 'slides/render.ts', 'suite/bytes.ts')
    expect(marks.filter(({ text }) => /<svg[\s>]/.test(text)).map(({ file }) => file)).toEqual([])
  })

  it('has no arrow, tick or cross typed as a character', () => {
    const templates = files.filter(({ file }) => file.endsWith('.vue')).map(({ file, text }) => ({ file, text: text.slice(text.indexOf('<template>'), text.lastIndexOf('</template>')).replace(/<!--[\s\S]*?-->/g, '') }))
    expect(templates.filter(({ text }) => /[‹›⋯✓×→←↗⌄•]/.test(text)).map(({ file }) => file)).toEqual([])
  })

  it('has no drawing that nothing uses', () => {
    const all = except('components/icons.ts').map(({ text }) => text).join('\n')
    expect(Object.keys(ICONS).filter(name => !new RegExp(`['"]${name}['"]`).test(all))).toEqual([])
  })
})
