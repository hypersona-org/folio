/**
 * A to-do's tags in the order they show. Hypersona keeps them as a set (`schema:keywords`, one value per tag), so they
 * come back in no particular order: by the alphabet, with numbers counted ("Bed 2" before "Bed 10"), they stay put.
 */
export function sortedTags(tags: readonly string[] | undefined): string[] {
  return [...(tags ?? [])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
}
