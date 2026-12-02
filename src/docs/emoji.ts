/** The icons a page can have (round v126): emoji, each with the words a search finds it by. */
export const EMOJI: { char: string, words: string }[] = [
  { char: '📄', words: 'page document' }, { char: '📝', words: 'note memo write' }, { char: '📌', words: 'pin' },
  { char: '📎', words: 'clip attach' }, { char: '📚', words: 'books library read' }, { char: '📖', words: 'book open read' },
  { char: '🗂️', words: 'folders files' }, { char: '🗒️', words: 'notepad list' }, { char: '📅', words: 'calendar date plan' },
  { char: '🗓️', words: 'calendar schedule' }, { char: '⏰', words: 'alarm time' }, { char: '✅', words: 'done check task' },
  { char: '💡', words: 'idea light' }, { char: '🎯', words: 'goal target' }, { char: '🚀', words: 'launch rocket' },
  { char: '⭐', words: 'star favourite' }, { char: '🔥', words: 'fire hot' }, { char: '⚡', words: 'lightning fast' },
  { char: '🧭', words: 'compass direction' }, { char: '🗺️', words: 'map trip travel' }, { char: '✈️', words: 'plane travel trip' },
  { char: '🏠', words: 'home house' }, { char: '🏡', words: 'house garden home' }, { char: '🌱', words: 'sprout plant garden grow' },
  { char: '🌿', words: 'herb leaf plant' }, { char: '🌻', words: 'sunflower flower garden' }, { char: '🌳', words: 'tree' },
  { char: '🍅', words: 'tomato vegetable' }, { char: '🥕', words: 'carrot vegetable' }, { char: '🍳', words: 'cooking recipe' },
  { char: '☕', words: 'coffee' }, { char: '🍷', words: 'wine' }, { char: '🎂', words: 'cake birthday' },
  { char: '🎉', words: 'party celebrate' }, { char: '🎁', words: 'gift present' }, { char: '❤️', words: 'heart love' },
  { char: '👪', words: 'family' }, { char: '👋', words: 'hello wave' }, { char: '🤝', words: 'meeting deal handshake' },
  { char: '💬', words: 'chat talk comment' }, { char: '📣', words: 'announce megaphone' }, { char: '✉️', words: 'mail letter' },
  { char: '💼', words: 'work briefcase' }, { char: '💰', words: 'money budget' }, { char: '📈', words: 'growth chart up' },
  { char: '📊', words: 'chart report' }, { char: '🧾', words: 'receipt invoice' }, { char: '🏦', words: 'bank' },
  { char: '🛠️', words: 'tools build fix' }, { char: '⚙️', words: 'settings gear' }, { char: '💻', words: 'laptop computer code' },
  { char: '🧪', words: 'test experiment' }, { char: '🔒', words: 'lock private secret' }, { char: '🔑', words: 'key' },
  { char: '🏃', words: 'run sport' }, { char: '🧘', words: 'yoga calm' }, { char: '🎵', words: 'music' },
  { char: '🎨', words: 'art paint design' }, { char: '📷', words: 'camera photo' }, { char: '🎬', words: 'film movie' },
  { char: '🐾', words: 'pet paw' }, { char: '☀️', words: 'sun summer' }, { char: '❄️', words: 'snow winter' },
]

/** The emoji whose words start with what the person typed, or all of them. */
export function findEmoji(query: string): string[] {
  const q = query.trim().toLowerCase()
  return EMOJI.filter(e => q === '' || e.words.split(' ').some(w => w.startsWith(q))).map(e => e.char)
}
