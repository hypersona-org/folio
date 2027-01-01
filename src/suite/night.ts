import { computed, ref } from 'vue'

/**
 * Light or dark (round v326). Folio follows the device until the person chooses otherwise; the choice stays on this
 * device. A choice for what the device already does is no choice: Folio then follows the device again.
 */
const KEY = 'folio.look'
type Look = 'light' | 'dark'

const system = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
const deviceDark = ref(system?.matches === true)
const chosen = ref(kept())

function kept(): Look | undefined {
  try {
    const look = window.localStorage.getItem(KEY)
    return look === 'light' || look === 'dark' ? look : undefined
  }
  catch {
    return undefined
  }
}

export const night = computed(() => chosen.value === undefined ? deviceDark.value : chosen.value === 'dark')

export function turn(): void {
  const look: Look = night.value ? 'light' : 'dark'
  chosen.value = (look === 'dark') === deviceDark.value ? undefined : look
  try {
    if (chosen.value === undefined) window.localStorage.removeItem(KEY)
    else window.localStorage.setItem(KEY, chosen.value)
  }
  catch {
    // Storage is full or closed: the choice then holds for this page only.
  }
}

system?.addEventListener?.('change', (event) => { deviceDark.value = event.matches })
// Another tab of Folio, or a disconnect there, changed it.
globalThis.addEventListener?.('storage', (event) => {
  if (event.key === KEY || event.key === null) chosen.value = kept()
})

/** The page's colour by night, for the browser's own bar: `--f2-bg` in colours.css. */
const NIGHT = '#1a1917'

/** Puts the night on the whole page, or takes it off, with the browser's bar in the same colour. */
export function show(on: boolean, day: string): void {
  document.documentElement.classList.toggle('night', on)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? NIGHT : day)
}
