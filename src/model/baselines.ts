import { z } from 'zod'
import { PrRecordStore, type RecordStorage } from './prRecordStore'
import { headBlobId, type PrFile } from './types'

/**
 * GitHub knows that a file was marked as viewed, but not which version of it
 * was viewed. A baseline is our own record of that version, so that when the
 * file changes later we can show only what changed since then.
 */
const baselineSchema = z.object({
  /** Blob of the head version that was viewed (see `headBlobId`) */
  blob: z.string(),
  /** Head commit of the pull request when the baseline was recorded */
  commit: z.string(),
  /**
   * The commit that the diff of the pull request started from, so that the
   * changes of a later merge of the base branch can be told apart. Missing in
   * the baselines that were recorded before it was stored.
   */
  mergeBase: z.string().optional(),
  at: z.number(),
})

export type Baseline = z.infer<typeof baselineSchema>
export type BaselineMap = Record<string, Baseline>

type FileForBaseline = Pick<PrFile, 'path' | 'status' | 'blobSha' | 'viewedState'>

/**
 * How long a new head commit must be known before a file that GitHub reports
 * as viewed can replace an existing baseline. Right after a push GitHub can
 * still report the old viewed state together with the new content, and
 * accepting that would lose the version that was really viewed.
 */
export const BASELINE_SETTLE_MS = 30_000

/**
 * Updates the baselines from what GitHub reports. A file stays viewed only
 * while it does not change, so a viewed file was viewed with its current
 * content, even when it was marked on github.com or in another editor.
 */
export function reconcileBaselines(args: {
  current: BaselineMap
  files: readonly FileForBaseline[]
  headSha: string
  /** The merge base of the head commit */
  mergeBase: string
  /** When this head commit was first seen */
  headFirstSeenAt: number
  now: number
}): { next: BaselineMap; changed: boolean } {
  const { current, files, headSha, mergeBase, headFirstSeenAt, now } = args
  const next: BaselineMap = {}
  let changed = false
  const headSettled = now - headFirstSeenAt >= BASELINE_SETTLE_MS

  for (const file of files) {
    const existing = current[file.path]
    const blob = headBlobId(file)

    if (file.viewedState === 'VIEWED' && blob !== undefined) {
      if (!existing || (existing.blob !== blob && headSettled)) {
        next[file.path] = { blob, commit: headSha, mergeBase, at: now }
        changed = true
        continue
      }
      // the viewed content is the current one, so it belongs to this merge base
      if (existing.blob === blob && existing.mergeBase === undefined) {
        next[file.path] = { ...existing, mergeBase }
        changed = true
        continue
      }
    }

    if (existing) next[file.path] = existing
  }

  // files that left the pull request have nothing left to compare
  if (Object.keys(next).length !== Object.keys(current).length) changed = true

  return { next, changed }
}

/** Records the versions that the user marked as viewed in this extension */
export function markViewedBaselines(
  current: BaselineMap,
  files: readonly { path: string; blob: string | undefined }[],
  head: { sha: string; mergeBase: string },
  now: number,
): BaselineMap {
  const next = { ...current }
  for (const file of files) {
    if (file.blob === undefined) continue
    next[file.path] = {
      blob: file.blob,
      commit: head.sha,
      mergeBase: head.mergeBase,
      at: now,
    }
  }
  return next
}

export function removeBaselines(
  current: BaselineMap,
  paths: readonly string[],
): BaselineMap {
  const next = { ...current }
  for (const path of paths) delete next[path]
  return next
}

/**
 * Whether the file has changes that were made after it was viewed and that
 * can be shown on their own.
 */
export function isChangedSinceViewed(
  file: FileForBaseline,
  baseline: Baseline | undefined,
): baseline is Baseline {
  if (!baseline || file.viewedState === 'VIEWED') return false
  const blob = headBlobId(file)
  return blob !== undefined && blob !== baseline.blob
}

/**
 * Adds the merge base to the baselines of a commit that were recorded
 * without it. Returns undefined when none of them needed it.
 */
export function withMergeBase(
  current: BaselineMap,
  commit: string,
  mergeBase: string,
): BaselineMap | undefined {
  let next: BaselineMap | undefined
  for (const [path, baseline] of Object.entries(current)) {
    if (baseline.commit !== commit || baseline.mergeBase !== undefined) continue
    next ??= { ...current }
    next[path] = { ...baseline, mergeBase }
  }
  return next
}

export type BaselineStorage = RecordStorage

/** Keeps the baselines of each pull request in the storage of the extension */
export class BaselineStore extends PrRecordStore<Baseline> {
  constructor(storage: RecordStorage) {
    super(storage, 'baselines:v1:', baselineSchema)
  }
}
