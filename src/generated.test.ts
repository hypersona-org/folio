import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { pathToFileURL } from 'node:url'

const here = (path: string) => join(import.meta.dirname, path)
// The SDK's code generator, as installed from npm: the same one `npm run generate` runs.
const { run } = await import(pathToFileURL(here('../node_modules/@hypersona-org/sdk/dist/cli.js')).href) as { run: (args: string[]) => number }

it('keeps the generated binding in step with the shape documents (npm run generate)', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'ownderlist-')), 'todo.ts')
  const code = run([
    '--schema', here('../shape/Todo.schema.json'),
    '--context', here('../shape/Todo.context.jsonld'),
    '--slug', 'todo',
    '--version', '1.4.0',
    '--iri', 'https://hypersona.org/shapehub/todo@1.4.0#Todo',
    '--concepts', here('../shape/todo-status-1.1.0.jsonld'),
    '--import', '@hypersona-org/sdk',
    '--out', out,
  ])
  expect(code).toBe(0)
  expect(readFileSync(out, 'utf8')).toBe(readFileSync(here('./generated/todo.ts'), 'utf8'))
})
