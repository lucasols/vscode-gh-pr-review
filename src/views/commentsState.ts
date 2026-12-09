import type { PrDetail, PrSummary, ReviewThread } from '../model/types'
import type { CommentsState, CommentsThread } from '../shared/commentsProtocol'
import { hunkSnippet } from '../util/diffHunk'

/** How many threads of the pull request are in each state, for the Changes view */
export function countThreads(detail: Pick<PrDetail, 'threads'>): {
  total: number
  unresolved: number
} {
  const threads = detail.threads.filter((thread) => thread.comments.length > 0)
  return {
    total: threads.length,
    unresolved: threads.filter((thread) => !thread.isResolved).length,
  }
}

function toThread(thread: ReviewThread, isKept: (commentId: string) => boolean): CommentsThread {
  // an outdated thread is not on a line of the current diff anymore
  const isCurrent = thread.line !== undefined
  const line = thread.line ?? thread.originalLine
  const startLine = isCurrent ? thread.startLine : thread.originalStartLine

  // the hunk has the numbers of the diff that the thread was added to
  const shift =
    thread.line !== undefined && thread.originalLine !== undefined ?
      thread.line - thread.originalLine
    : 0
  const snippet =
    thread.isFileLevel ?
      []
    : hunkSnippet(thread.diffHunk, {
        side: thread.side,
        line: thread.originalLine,
        startLine: thread.originalStartLine,
      })

  return {
    id: thread.id,
    path: thread.path,
    line: thread.isFileLevel ? undefined : line,
    startLine: thread.isFileLevel || startLine === line ? undefined : startLine,
    side: thread.side,
    isResolved: thread.isResolved,
    isOutdated: thread.isOutdated,
    isFileLevel: thread.isFileLevel,
    canResolve: thread.canResolve,
    canUnresolve: thread.canUnresolve,
    canReply: thread.canReply,
    snippet: snippet.map((item) => {
      const number = thread.side === 'RIGHT' ? item.newLine : item.oldLine
      return {
        kind: item.kind,
        line: number === undefined ? undefined : number + shift,
        text: item.text,
      }
    }),
    comments: thread.comments.map((comment) => ({
      id: comment.id,
      author: comment.author,
      body: comment.body,
      bodyHtml: comment.bodyHtml,
      createdAt: comment.createdAt,
      url: comment.url,
      isPending: comment.isPending,
      isKept: comment.isPending && isKept(comment.id),
      canEdit: comment.canEdit,
      canDelete: comment.canDelete,
    })),
  }
}

/** Builds what the page of the review comments of a pull request shows */
export function buildCommentsState(args: {
  prKey: string
  detail: Pick<PrDetail, 'threads' | 'pendingReview'> & {
    summary: Pick<PrSummary, 'number' | 'title' | 'url'>
    files: readonly { path: string }[]
  }
  isKept: (commentId: string) => boolean
  refreshError: string | undefined
}): CommentsState {
  const { detail } = args
  const { summary } = detail

  // the files in the order of the pull request, then the ones that it lost
  const fileOrder = new Map(detail.files.map((file, index) => [file.path, index]))
  const orderOf = (thread: ReviewThread) => fileOrder.get(thread.path) ?? detail.files.length
  // a comment on the whole file comes before the ones on its lines
  const lineOf = (thread: ReviewThread) =>
    thread.isFileLevel ? 0 : (thread.line ?? thread.originalLine ?? 0)
  const createdAt = (thread: ReviewThread) => thread.comments[0]?.createdAt ?? ''

  const threads = detail.threads
    .filter((thread) => thread.comments.length > 0)
    .sort(
      (a, b) =>
        orderOf(a) - orderOf(b) ||
        a.path.localeCompare(b.path) ||
        lineOf(a) - lineOf(b) ||
        createdAt(a).localeCompare(createdAt(b)),
    )

  return {
    prKey: args.prKey,
    number: summary.number,
    title: summary.title,
    url: summary.url,
    threads: threads.map((thread) => toThread(thread, args.isKept)),
    pendingReviewComments: detail.pendingReview?.commentCount,
    refreshError: args.refreshError,
  }
}
