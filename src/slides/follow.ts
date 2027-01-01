/**
 * Where entry `at` of a row is after the row was changed elsewhere, such as a slide of a deck or a line of its Markdown.
 * What is the same from the start and from the end kept its place; an entry between those was itself changed.
 */
export function followed(before: readonly string[], after: readonly string[], at: number): number | undefined {
  const most = Math.min(before.length, after.length)
  let start = 0
  while (start < most && before[start] === after[start]) start++
  if (at < start) return at
  let end = 0
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end++
  return at >= before.length - end ? at + after.length - before.length : undefined
}
