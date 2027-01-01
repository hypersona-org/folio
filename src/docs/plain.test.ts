import { expect, it } from 'vitest'
import { plainLine } from './plain'

it.each([
  ['Read **Dune** and *then* `sleep`', 'Read Dune and then sleep'],
  ['[Read **Dune** \\[2\\]](https://hypersona.test/p/1/r/2) too', 'Read Dune [2] too'],
  ['~~Not~~ this, 2 * 3 * 4 and snake_case_name', 'Not this, 2 * 3 * 4 and snake_case_name'],
  ['Literal \\*stars\\* &amp; more', 'Literal *stars* & more'],
  ['[Milk](https://hypersona.test/p/1/r/2) and\\', 'Milk and'],
  ['Ends with a backslash \\\\', 'Ends with a backslash \\'],
  ['', ''],
])('reads %s as its words', (markdown, words) => {
  expect(plainLine(markdown)).toBe(words)
})
