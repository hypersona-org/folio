/**
 * Where entry `at` of a row is after the row was changed elsewhere, such as a slide of a deck or a line of its Markdown.
 * What is the same from the start and from the end kept its place. An entry between those was moved when it is there
 * once before and once after, and otherwise itself changed.
 */
export function followed(before: readonly string[], after: readonly string[], at: number): number | undefined {
  const most = Math.min(before.length, after.length)
  let start = 0
  while (start < most && before[start] === after[start]) start++
  if (at < start) return at
  let end = 0
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end++
  if (at >= before.length - end) return at + after.length - before.length
  const entry = before[at]
  const once = (row: readonly string[]) => row.indexOf(entry!) === row.lastIndexOf(entry!)
  const now = entry === undefined ? -1 : after.indexOf(entry)
  return now >= 0 && once(before) && once(after) ? now : undefined
}
