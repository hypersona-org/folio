import { describe, expect, it, vi } from 'vitest'
import { NotFinished, draw, drawn, plainTree } from './mermaid'

const read = (inside: string) => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${inside}</svg>`, 'image/svg+xml').documentElement
const plain = (inside: string) => {
  const root = read(inside)
  plainTree(root)
  return root.innerHTML
}
const failure = (code: string) => draw(code, 900).then(() => undefined, (error: unknown) => error)

describe('A drawing made of code', () => {
  it('holds the words of the code and the size it was made for', async () => {
    const { svg, width, height } = await draw('flowchart LR\n  A[Throw] --> B[Dry for a week]', 900)
    expect(svg.textContent).toContain('Dry for a week')
    expect(width).toBeGreaterThan(height)
  })

  it('goes from top to bottom where it does not fit from left to right', async () => {
    const steps = 'flowchart LR\n  A[Throw] --> B[Dry for a week] --> C[First firing] --> D[Glaze it twice] --> E[Shelf]'
    expect((await draw(steps, 900)).width).toBeGreaterThan(500)
    const narrow = await draw(steps, 320)
    expect(narrow.width).toBeLessThanOrEqual(320)
    expect(narrow.height).toBeGreaterThan(narrow.width)
  })

  it('is made once, and each place gets a copy of its own', async () => {
    const code = 'flowchart LR\n  A --> B'
    expect(drawn(code, 900)).toBeUndefined()
    const first = await draw(code, 900)
    const second = drawn(code, 900) as typeof first
    expect(second.svg.outerHTML).toBe(first.svg.outerHTML)
    expect(second.svg).not.toBe(first.svg)
  })

  it('says at which line of the code reading stopped, counted from the first', async () => {
    expect(await failure('%% a note\nflowchart LR\n  A --> B\n  B --> C[Glaze\n  C --> D')).toMatchObject({ line: 4, tooMuch: false })
    expect(await failure('sequenceDiagram\n  A->>B: x\n  A->>')).toMatchObject({ line: 3 })
    expect(await failure('words that are no drawing')).toBeInstanceOf(NotFinished)
    // The second time without reading it again.
    expect(drawn('words that are no drawing', 900)).toBeInstanceOf(NotFinished)
  })

  it('says when there is too much for one drawing', async () => {
    const many = Array.from({ length: 5000 }, (_, i) => `  N${i} --> N${i + 1}`).join('\n')
    expect(await failure(`flowchart LR\n${many}`)).toMatchObject({ tooMuch: true, line: undefined })
  })

  it('takes no safety setting, link, picture or script from the code', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    const { svg } = await draw([
      '%%{init: {"securityLevel": "loose", "secure": [], "htmlLabels": true, "imageLabels": true, "flowchart": {"htmlLabels": true}}}%%',
      'flowchart TD',
      '  A["<img src=\'https://out.example/x.png\' onerror=\'alert(1)\'>Hello"] --> B[Two]',
      '  click A "https://out.example/"',
      '  click B call alert("x")',
    ].join('\n'), 900)
    expect(svg.textContent).toContain('Two')
    expect(svg.querySelectorAll('a, image, img, script, style, foreignObject, [onclick], [onerror]')).toHaveLength(0)
    expect(svg.outerHTML).not.toMatch(/href="https|url\(http/)
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe('What goes on the page of a drawing', () => {
  it('is shapes and words', () => {
    expect(plain('<g class="node"><rect x="1" fill="#fff"/><text>Throw</text></g>')).toContain('Throw')
    expect(plain('<script>alert(1)</script><style>*{}</style><image href="https://out.example/x"/><foreignObject><p xmlns="http://www.w3.org/1999/xhtml">x</p></foreignObject><animate/>')).toBe('')
  })

  it('has the words of a link without the link', () => {
    const left = plain('<a href="https://out.example/"><text>Read on</text></a>')
    expect(left).toContain('Read on')
    expect(left).not.toMatch(/<a|out\.example/)
  })

  it('has no handler, and only addresses inside the drawing', () => {
    const left = plain('<rect onclick="alert(1)" fill="url(https://out.example/x)" style="fill:url( \'//out.example/y\')"/><path marker-end="url(#head)" mask="url(&quot;#m&quot;)"/><use xlink:href="https://out.example/z#a"/><use href="#shape"/>')
    expect(left).not.toMatch(/onclick|out\.example/)
    expect(left).toContain('url(#head)')
    expect(left).toContain('#m')
    expect(left).toContain('href="#shape"')
  })

  it.each([
    'image-set("https://out.example/x" 1x)', 'src("https://out.example/x")', 'image("https://out.example/x")', '\\75rl(https://out.example/x)',
  ])('has no address written in another way: %s', (value) => {
    const left = plain(`<rect fill='${value}' style='fill: ${value}'/>`)
    expect(left).toContain('<rect')
    expect(left).not.toMatch(/out\.example|fill/)
  })
})
