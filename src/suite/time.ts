/** "2 min ago", "3 h ago", "yesterday", or the day, for when something was suggested or said. */
export function ago(iso: string | undefined, now = new Date()): string | undefined {
  if (iso === undefined) return undefined
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return undefined
  const minutes = Math.round((now.getTime() - then.getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  if (hours < 48) return 'yesterday'
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
