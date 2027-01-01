// What a person types in "Add one, such as “Call the printer tomorrow”": the name, and the day at its end. Only the end
// of the line is read, and the day shows beside the field before the to-do is added, so a name that merely holds a day
// ("Watch Friday Night Lights") stays as it is.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const NUMBERS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4 }

const DAY = [
  '(?<near>today|tonight|tomorrow)',
  `(?<weekday>${DAYS.join('|')})`,
  `(?:(?:${DAYS.join('|')}),? )?(?<date>\\d{1,2}) (?<month>${MONTHS.join('|')})(?: (?<year>\\d{4}))?`,
  `in (?<count>\\d{1,2}|${Object.keys(NUMBERS).join('|')}) (?<unit>days?|weeks?)`,
].join('|')
const TIME = '(?:at )?\\d{1,2}(?:[:.]\\d{2}(?: ?[ap]m)?| ?[ap]m)'
const LINE = new RegExp(`^(?<name>.+?),? (?:(?:by|before|due|on) )?(?:${DAY})(?<time>,? ${TIME})?$`, 'i')
/** Words that need what follows them: "every Friday", "basil for Sunday" and "the week after tomorrow" are no due days. */
const HANGING = /(?:^| )(?:a|about|after|an|and|every|for|from|in|last|next|not|of|or|since|the|this|till|to|until|with)$/i

export interface Quick {
  name: string
  /** The start of the day it is due, as a stored due time. */
  due?: string
}

/** Reads the name and the day of a new to-do. A time stays in the name: a to-do keeps a day, not an hour. */
export function quick(words: string, now: Date = new Date()): Quick {
  const line = words.trim().replace(/\s+/g, ' ')
  const groups = LINE.exec(line)?.groups
  if (groups === undefined || HANGING.test(groups.name!)) return { name: line }
  const day = dayOf(groups, now)
  return day === undefined ? { name: line } : { name: `${groups.name}${groups.time ?? ''}`, due: day.toISOString() }
}

function dayOf(groups: Record<string, string | undefined>, now: Date): Date | undefined {
  const later = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)
  if (groups.near !== undefined) return later(groups.near.toLowerCase() === 'tomorrow' ? 1 : 0)
  // The name of today's own weekday means the one a week from now.
  if (groups.weekday !== undefined) return later((DAYS.indexOf(groups.weekday.toLowerCase()) - now.getDay() + 7) % 7 || 7)
  if (groups.count !== undefined) {
    const count = NUMBERS[groups.count.toLowerCase()] ?? Number(groups.count)
    return later(count * (groups.unit!.toLowerCase().startsWith('week') ? 7 : 1))
  }
  const date = Number(groups.date)
  const month = MONTHS.indexOf(groups.month!.toLowerCase())
  const inYear = (year: number) => new Date(year, month, date)
  // Without a year it is the next such day.
  const day = groups.year !== undefined
    ? inYear(Number(groups.year))
    : inYear(now.getFullYear()) < later(0) ? inYear(now.getFullYear() + 1) : inYear(now.getFullYear())
  return day.getMonth() === month && day.getDate() === date ? day : undefined
}
