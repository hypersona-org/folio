/**
 * Pictures from the person's Hypersona, read with the app's token and kept for as long as the page shows them. Pictures
 * from anywhere else are not loaded.
 */
export function pictureLoader(authed: typeof fetch, issuer: string) {
  const urls = new Map<string, string>()
  return {
    async load(src: string): Promise<string | undefined> {
      if (!src.startsWith(`${issuer}/`)) return undefined
      if (urls.has(src)) return urls.get(src)
      try {
        const response = await authed(src)
        if (!response.ok) return undefined
        const url = URL.createObjectURL(await response.blob())
        urls.set(src, url)
        return url
      }
      catch {
        return undefined
      }
    },
    close(): void {
      urls.forEach(url => URL.revokeObjectURL(url))
      urls.clear()
    },
  }
}
