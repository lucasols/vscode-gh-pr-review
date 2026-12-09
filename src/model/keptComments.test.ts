import { describe, expect, test, vi } from 'vitest'
import { KeptCommentStore, KeptComments, pendingComments } from './keptComments'
import type { RecordStorage } from './prRecordStore'
import type { ReviewComment, ReviewThread } from './types'

function createStorage(): RecordStorage & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>()
  return {
    data,
    keys: () => [...data.keys()],
    get: (key) => data.get(key),
    update: (key, value) => {
      if (value === undefined) data.delete(key)
      else data.set(key, value)
      return Promise.resolve()
    },
  }
}

function comment(id: string, isPending: boolean): ReviewComment {
  return {
    id,
    body: id,
    bodyHtml: id,
    createdAt: '',
    url: '',
    author: undefined,
    isPending,
    canEdit: true,
    canDelete: true,
  }
}

function thread(id: string, comments: ReviewComment[]): ReviewThread {
  return {
    id,
    path: 'a.ts',
    line: 1,
    startLine: undefined,
    originalLine: 1,
    originalStartLine: undefined,
    diffHunk: undefined,
    side: 'RIGHT',
    isResolved: false,
    isOutdated: false,
    isFileLevel: false,
    canResolve: true,
    canUnresolve: false,
    canReply: true,
    comments,
  }
}

const PR = 'acme/app#7'

function setup() {
  const storage = createStorage()
  const kept = new KeptComments({ records: new KeptCommentStore(storage), now: () => 1 })
  return { storage, kept }
}

describe('KeptComments', () => {
  const detail = {
    threads: [
      thread('t1', [comment('published', false), comment('reply', true)]),
      thread('t2', [comment('new', true)]),
    ],
  }

  test('lists the pending comments of every thread', () => {
    expect(pendingComments(detail).map((item) => item.id)).toEqual(['reply', 'new'])
  })

  test('the pending comments start unkept', () => {
    const { kept } = setup()
    expect(kept.unkept(PR, detail).map((item) => item.id)).toEqual(['reply', 'new'])
  })

  test('keeps and unkeeps a comment, firing only on a change', () => {
    const { kept } = setup()
    const listener = vi.fn()
    kept.onDidChange(listener)

    kept.setKept(PR, 'new', true)
    kept.setKept(PR, 'new', true)
    expect(kept.isKept(PR, 'new')).toBe(true)
    expect(kept.unkept(PR, detail).map((item) => item.id)).toEqual(['reply'])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith(PR)

    kept.setKept(PR, 'new', false)
    expect(kept.isKept(PR, 'new')).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  test('is stored, so another instance sees it', () => {
    const { storage, kept } = setup()
    kept.setKept(PR, 'new', true)
    const other = new KeptComments({ records: new KeptCommentStore(storage), now: () => 2 })
    expect(other.isKept(PR, 'new')).toBe(true)
  })

  test('drops the comments that are not pending anymore', () => {
    const { storage, kept } = setup()
    kept.setKept(PR, 'reply', true)
    kept.setKept(PR, 'new', true)

    kept.retainPending(PR, { threads: [thread('t2', [comment('new', true)])] })
    expect(kept.isKept(PR, 'reply')).toBe(false)
    expect(kept.isKept(PR, 'new')).toBe(true)

    kept.retainPending(PR, { threads: [] })
    expect(storage.data.size).toBe(0)
  })
})
