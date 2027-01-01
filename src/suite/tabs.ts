import type { Unsent } from './unsent'

const CHANNEL = 'folio-tabs'
const LOCK = 'folio-tab '

const webLocks = (): LockManager | null | undefined => (typeof navigator === 'undefined' ? undefined : navigator.locks as LockManager | null | undefined)

/** Holds a lock until `release` is called, or the tab ends, however it ends. Nothing in a browser without Web Locks. */
export function hold(name: string): { name: string, release: () => void } {
  let release: () => void = () => undefined
  const released = new Promise<void>((resolve) => { release = resolve })
  void webLocks()?.request(name, () => released).catch(() => undefined)
  return { name, release }
}

/** The names of the locks that are held now, in every tab, and how many tabs of Folio are open. */
export async function held(): Promise<{ names: string[], tabs: number }> {
  const now = await webLocks()?.query().catch(() => undefined)
  const names = (now?.held ?? []).flatMap(({ name }) => name ?? [])
  return { names, tabs: names.filter(name => name.startsWith(LOCK)).length }
}

type Message = { ask: string } | { answer: string, tab: string, unsent: Unsent[] }

/**
 * The open tabs of Folio. Before a disconnect the tab where it was pressed asks the others to send what they still
 * have, and hears what is left. Each tab holds a lock as long as it is open, so a tab that does not answer is noticed.
 */
export class Tabs {
  private readonly id = crypto.randomUUID()
  private readonly channel: BroadcastChannel | undefined
  private readonly send: () => Promise<Unsent[]>
  private readonly answers = new Map<string, (tab: string, unsent: Unsent[]) => void>()
  private readonly open = hold(LOCK + this.id)

  /** `send` sends what this tab still has, and says what is left after that. */
  constructor(send: () => Promise<Unsent[]>) {
    this.send = send
    this.channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(CHANNEL)
    this.channel?.addEventListener('message', ({ data }: MessageEvent<Message>) => void this.heard(data))
  }

  /** What the other tabs could not send, and how many of them did not answer within `limit` ms. */
  async ask(limit: number): Promise<{ unsent: Unsent[], silent: number }> {
    const { channel } = this
    if (channel === undefined) return { unsent: [], silent: 0 }
    const { names } = await held()
    const waiting = new Set(names.filter(name => name.startsWith(LOCK)).map(name => name.slice(LOCK.length)))
    waiting.delete(this.id)
    const unsent: Unsent[] = []
    if (waiting.size === 0) return { unsent, silent: 0 }
    const question = crypto.randomUUID()
    await new Promise<void>((resolve) => {
      const late = setTimeout(resolve, limit)
      this.answers.set(question, (tab, left) => {
        if (!waiting.delete(tab)) return
        unsent.push(...left)
        if (waiting.size > 0) return
        clearTimeout(late)
        resolve()
      })
      channel.postMessage({ ask: question } satisfies Message)
    })
    this.answers.delete(question)
    return { unsent, silent: waiting.size }
  }

  close(): void {
    this.open.release()
    this.channel?.close()
  }

  private async heard(message: Message): Promise<void> {
    if ('answer' in message) {
      this.answers.get(message.answer)?.(message.tab, message.unsent)
      return
    }
    try {
      const unsent = await this.send()
      this.channel?.postMessage({ answer: message.ask, tab: this.id, unsent } satisfies Message)
    }
    catch (error) {
      // It closed meanwhile, or could not look. The tab that asked counts it as one that did not answer.
      console.warn('Folio could not tell another tab what is not sent yet', error)
    }
  }
}
