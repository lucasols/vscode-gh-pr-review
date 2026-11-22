import { parsePrKey, prKey, type IssueRefInfo, type PrRef } from './types'

/** How long a title and a state are shown before they are loaded again */
export const ISSUE_REF_TTL_MS = 5 * 60 * 1000
const MAX_ENTRIES = 1000

type Fetch = (refs: readonly PrRef[]) => Promise<(IssueRefInfo | undefined)[]>

/**
 * The issues and the pull requests that the descriptions and the comments
 * link to, loaded together and kept for a while, so that each page that links
 * to them does not load them again.
 */
export class IssueRefs {
  private readonly entries = new Map<
    string,
    { info: IssueRefInfo | undefined; at: number }
  >()
  private readonly pending = new Map<string, Promise<IssueRefInfo | undefined>>()

  constructor(
    private readonly fetch: Fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * The references among `keys` (`owner/name#number`) that could be loaded.
   * Undefined for one that does not exist or that the viewer cannot see. One
   * that failed to load is left out, so that it is asked for again later.
   */
  async resolve(keys: readonly string[]): Promise<Map<string, IssueRefInfo | undefined>> {
    const refs = new Map<string, PrRef>()
    for (const key of keys) {
      const ref = parsePrKey(key)
      if (ref) refs.set(prKey(ref), ref)
    }

    const now = this.now()
    const results = new Map<string, IssueRefInfo | undefined>()
    const waiting: [string, Promise<IssueRefInfo | undefined>][] = []
    const missing: [string, PrRef][] = []

    for (const [key, ref] of refs) {
      const entry = this.entries.get(key)
      if (entry && now - entry.at < ISSUE_REF_TTL_MS) {
        results.set(key, entry.info)
        continue
      }
      const pending = this.pending.get(key)
      if (pending) waiting.push([key, pending])
      else missing.push([key, ref])
    }

    if (missing.length > 0) {
      const batch = this.fetch(missing.map(([, ref]) => ref))
      missing.forEach(([key], index) => {
        const promise = batch.then((infos) => infos[index])
        this.pending.set(key, promise)
        waiting.push([key, promise])
        void promise.then(
          (info) => this.store(key, info, promise),
          () => this.forget(key, promise),
        )
      })
    }

    const settled = await Promise.allSettled(waiting.map(([, promise]) => promise))
    settled.forEach((result, index) => {
      const pair = waiting[index]
      if (pair && result.status === 'fulfilled') results.set(pair[0], result.value)
    })
    return results
  }

  /** The next `resolve` loads every reference again */
  clear(): void {
    this.entries.clear()
    this.pending.clear()
  }

  private store(
    key: string,
    info: IssueRefInfo | undefined,
    promise: Promise<IssueRefInfo | undefined>,
  ): void {
    // cleared while it loaded
    if (this.pending.get(key) !== promise) return
    this.pending.delete(key)
    this.entries.delete(key)
    this.entries.set(key, { info, at: this.now() })
    if (this.entries.size > MAX_ENTRIES) {
      const oldest = this.entries.keys().next()
      if (!oldest.done) this.entries.delete(oldest.value)
    }
  }

  private forget(key: string, promise: Promise<IssueRefInfo | undefined>): void {
    if (this.pending.get(key) === promise) this.pending.delete(key)
  }
}
