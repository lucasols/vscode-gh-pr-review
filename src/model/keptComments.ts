import { z } from 'zod'
import { Emitter } from '../util/emitter'
import { PrRecordStore, type RecordStorage } from './prRecordStore'
import type { PrDetail, ReviewComment } from './types'

const recordSchema = z.object({ at: z.number() })

/** Keeps the ids of the pending comments that were kept, per pull request */
export class KeptCommentStore extends PrRecordStore<z.infer<typeof recordSchema>> {
  constructor(storage: RecordStorage) {
    super(storage, 'keptComments:v1:', recordSchema)
  }
}

/** The pending comments of the viewer, which are published when the review is submitted */
export function pendingComments(detail: Pick<PrDetail, 'threads'>): ReviewComment[] {
  return detail.threads.flatMap((thread) =>
    thread.comments.filter((comment) => comment.isPending),
  )
}

/**
 * The pending comments that the user confirmed. Before a review is submitted
 * each pending comment is either kept or discarded; the kept state exists only
 * on this machine, GitHub does not know it.
 */
export class KeptComments {
  private readonly emitter = new Emitter<string>()
  /** Fires the key of the pull request whose kept comments changed */
  readonly onDidChange = this.emitter.event

  constructor(
    private readonly deps: { records: KeptCommentStore; now: () => number },
  ) {}

  isKept(prKey: string, commentId: string): boolean {
    return this.deps.records.get(prKey)[commentId] !== undefined
  }

  setKept(prKey: string, commentId: string, kept: boolean): void {
    const records = this.deps.records.get(prKey)
    if (kept === (records[commentId] !== undefined)) return
    const next = { ...records }
    if (kept) next[commentId] = { at: this.deps.now() }
    else delete next[commentId]
    this.deps.records.set(prKey, next, this.deps.now())
    this.emitter.fire(prKey)
  }

  /** The pending comments that are not kept yet */
  unkept(prKey: string, detail: Pick<PrDetail, 'threads'>): ReviewComment[] {
    return pendingComments(detail).filter((comment) => !this.isKept(prKey, comment.id))
  }

  /** Drops the records of comments that are not pending anymore (published or deleted) */
  retainPending(prKey: string, detail: Pick<PrDetail, 'threads'>): void {
    const records = this.deps.records.get(prKey)
    const pending = new Set(pendingComments(detail).map((comment) => comment.id))
    const ids = Object.keys(records)
    if (ids.every((id) => pending.has(id))) return
    const next = Object.fromEntries(Object.entries(records).filter(([id]) => pending.has(id)))
    this.deps.records.set(prKey, next, this.deps.now())
  }

  dispose(): void {
    this.emitter.dispose()
  }
}
