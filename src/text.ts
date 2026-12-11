/** The run of `char` at the end of `text`: `trailing('a\n\n', '\n')` is `'\n\n'`. */
export function trailing(text: string, char: string): string {
  let end = text.length
  while (end > 0 && text[end - 1] === char) end--
  return text.slice(end)
}

/** `text` without the run of `char` at its end: `withoutTrailing('https://a/b//', '/')` is `'https://a/b'`. */
export function withoutTrailing(text: string, char: string): string {
  return text.slice(0, text.length - trailing(text, char).length)
}
