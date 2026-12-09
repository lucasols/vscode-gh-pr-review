import { describe, expect, test } from 'vitest'
import type { ReviewComment, ReviewThread } from '../model/types'
import { buildCommentsState, countThreads } from './commentsState'

function comment(id: string, overrides: Partial<ReviewComment> = {}): ReviewComment {
  return {
    id,
    body: `body of ${id}`,
    bodyHtml: `<p>body of ${id}</p>`,
    createdAt: '2026-12-01T10:00:00Z',
    url: `https://github.com/acme/app/pull/7#discussion_${id}`,
    author: { login: 'ana', avatarUrl: undefined },
    isPending: false,
    canEdit: true,
    canDelete: true,
    ...overrides,
  }
}

function thread(id: string, overrides: Partial<ReviewThread> = {}): ReviewThread {
  return {
    id,
    path: 'src/a.ts',
    line: 12,
    startLine: undefined,
    originalLine: 12,
    originalStartLine: undefined,
    diffHunk: '@@ -10,2 +10,3 @@\n a\n b\n+c',
    side: 'RIGHT',
    isResolved: false,
    isOutdated: false,
    isFileLevel: false,
    canResolve: true,
    canUnresolve: false,
    canReply: true,
    comments: [comment(`${id}-1`)],
    ...overrides,
  }
}

function build(threads: ReviewThread[], kept: string[] = []) {
  return buildCommentsState({
    prKey: 'acme/app#7',
    detail: {
      summary: { number: 7, title: 'Add it', url: 'https://github.com/acme/app/pull/7' },
      files: [{ path: 'src/b.ts' }, { path: 'src/a.ts' }],
      threads,
      pendingReview: undefined,
    },
    isKept: (id) => kept.includes(id),
    refreshError: undefined,
  })
}

describe('buildCommentsState', () => {
  test('orders the threads by the files of the pull request and by line', () => {
    const state = build([
      thread('gone', { path: 'src/old.ts' }),
      thread('a-20', { line: 20 }),
      thread('a-file', { isFileLevel: true, line: undefined }),
      thread('a-5', { line: 5 }),
      thread('b', { path: 'src/b.ts' }),
      thread('empty', { comments: [] }),
    ])
    expect(state.threads.map((item) => item.id)).toEqual(['b', 'a-file', 'a-5', 'a-20', 'gone'])
  })

  test('numbers the lines of the diff in the version of the thread', () => {
    const [right] = build([thread('t')]).threads
    expect(right?.snippet).toEqual([
      { kind: 'context', line: 10, text: 'a' },
      { kind: 'context', line: 11, text: 'b' },
      { kind: 'add', line: 12, text: 'c' },
    ])

    const [left] = build([thread('t', { side: 'LEFT', line: 11, originalLine: 11 })]).threads
    expect(left?.snippet.map((item) => item.line)).toEqual([10, 11])
  })

  test('moves the numbers with a thread that later commits moved', () => {
    const [moved] = build([thread('t', { line: 15 })]).threads
    expect(moved?.line).toBe(15)
    expect(moved?.snippet.map((item) => item.line)).toEqual([13, 14, 15])
  })

  test('an outdated thread has the lines that it was added to', () => {
    const [outdated] = build([
      thread('t', {
        isOutdated: true,
        line: undefined,
        startLine: undefined,
        originalLine: 12,
        originalStartLine: 11,
      }),
    ]).threads
    expect(outdated).toMatchObject({ line: 12, startLine: 11, isOutdated: true })
  })

  test('a comment on the whole file has no line and no lines of the diff', () => {
    const [fileLevel] = build([thread('t', { isFileLevel: true, line: undefined })]).threads
    expect(fileLevel).toMatchObject({ line: undefined, startLine: undefined, snippet: [] })
  })

  test('only a pending comment can be kept', () => {
    const [item] = build(
      [
        thread('t', {
          comments: [comment('published'), comment('pending', { isPending: true })],
        }),
      ],
      ['published', 'pending'],
    ).threads
    expect(item?.comments.map((entry) => entry.isKept)).toEqual([false, true])
  })
})

test('countThreads leaves out the threads without comments', () => {
  expect(
    countThreads({
      threads: [thread('a'), thread('b', { isResolved: true }), thread('c', { comments: [] })],
    }),
  ).toEqual({ total: 2, unresolved: 1 })
})
