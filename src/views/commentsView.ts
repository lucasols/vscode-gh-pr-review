import * as vscode from 'vscode'
import { IssueRefs } from '../model/issueRefs'
import type { Services } from '../services'
import {
  commentsFromWebviewMessageSchema,
  type CommentsFromWebviewMessage,
  type CommentsToWebviewMessage,
} from '../shared/commentsProtocol'
import { errorMessage } from '../util/async'
import commentsCss from '../webview/comments.css'
import baseCss from '../webview/overview.css'
import { buildCommentsState, countThreads } from './commentsState'
import { openFileDiff, openThreadDiff } from './diffOpener'
import { webviewHtml, webviewRoot } from './webviewHtml'

export const COMMENTS_VIEW_ID = 'ghPrReview.comments'

export type CommentsViewActions = {
  /** Opens the comments of a thread in the editors that show it */
  expandThread: (threadId: string) => Promise<void>
}

/**
 * The view of the secondary side bar that lists the review comments of the
 * pull request of the checked-out branch (`PrStore.focusedKey`), like the
 * Changes view lists its files. It renders what the store has.
 */
export class CommentsView implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined
  /** The page loaded and asked for its state */
  private ready = false
  /** How many times each action is running (see `busy` in the protocol) */
  private readonly running = new Map<string, number>()
  private readonly issueRefs: IssueRefs
  private readonly subscriptions: vscode.Disposable[] = []

  constructor(
    private readonly services: Services,
    private readonly actions: CommentsViewActions,
  ) {
    const { store, keptComments } = services
    this.issueRefs = new IssueRefs((refs) => store.fetchIssueRefs(refs))
    this.subscriptions.push(
      vscode.window.registerWebviewViewProvider(COMMENTS_VIEW_ID, this, {
        // the filter, the scroll position and the replies that are being typed stay
        webviewOptions: { retainContextWhenHidden: true },
      }),
      store.onDidChangeFocus(() => this.post()),
      store.onDidChangeDetail((key) => {
        if (key === store.focusedKey) this.post()
      }),
      store.onDidChangeLists(() => this.post()),
      keptComments.onDidChange((key) => {
        if (key === store.focusedKey) this.post()
      }),
    )
  }

  /** Shows the view, which opens the secondary side bar when it is closed */
  async show(): Promise<void> {
    await vscode.commands.executeCommand(`${COMMENTS_VIEW_ID}.focus`)
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    const { extensionUri } = this.services.context
    this.view = view
    this.ready = false

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [webviewRoot(extensionUri)],
    }
    view.webview.onDidReceiveMessage((data: unknown) => {
      const parsed = commentsFromWebviewMessageSchema.safeParse(data)
      if (parsed.success) void this.handle(parsed.data)
    })
    view.onDidDispose(() => {
      if (this.view !== view) return
      this.view = undefined
      this.ready = false
    })
    view.webview.html = webviewHtml(view.webview, extensionUri, {
      script: 'comments.js',
      css: `${baseCss}\n${commentsCss}`,
    })
    this.post()
  }

  private send(message: CommentsToWebviewMessage): void {
    void this.view?.webview.postMessage(message)
  }

  private post(): void {
    const { view } = this
    if (!view) return
    const { store, keptComments } = this.services
    const prKey = store.focusedKey
    const detail = prKey ? store.getDetail(prKey) : undefined

    // the icon of the view shows how many threads are left, also while it is closed
    const unresolved = detail ? countThreads(detail).unresolved : 0
    view.description = prKey ? `#${prKey.slice(prKey.lastIndexOf('#') + 1)}` : undefined
    view.badge =
      unresolved > 0 ?
        {
          value: unresolved,
          tooltip: `${unresolved} unresolved ${unresolved === 1 ? 'thread' : 'threads'}`,
        }
      : undefined

    if (!this.ready) return
    if (!prKey) {
      this.send({ type: 'none' })
      return
    }
    if (!detail) {
      this.send({ type: 'loading', error: store.getDetailError(prKey) })
      return
    }
    this.send({
      type: 'state',
      state: buildCommentsState({
        prKey,
        detail,
        isKept: (commentId) => keptComments.isKept(prKey, commentId),
        refreshError: store.getDetailError(prKey),
      }),
    })
  }

  private sendBusy(): void {
    this.send({ type: 'busy', actions: [...this.running.keys()] })
  }

  private async run(action: string, failure: string, task: () => Promise<void>): Promise<void> {
    this.running.set(action, (this.running.get(action) ?? 0) + 1)
    this.sendBusy()
    try {
      await task()
    } catch (error) {
      void vscode.window.showErrorMessage(`${failure}: ${errorMessage(error)}`)
    } finally {
      const count = (this.running.get(action) ?? 1) - 1
      if (count > 0) this.running.set(action, count)
      else this.running.delete(action)
      this.sendBusy()
    }
  }

  private async handle(message: CommentsFromWebviewMessage): Promise<void> {
    const { store, keptComments } = this.services

    if (message.type === 'ready') {
      this.ready = true
      this.post()
      this.sendBusy()
      return
    }

    // the page shows the pull request of the branch, which can change while it is open
    const prKey = store.focusedKey
    if (!prKey) return
    const detail = store.getDetail(prKey)

    switch (message.type) {
      case 'openThread': {
        const thread = detail?.threads.find((item) => item.id === message.threadId)
        if (!thread) return
        await openThreadDiff(this.services, prKey, thread)
        await this.actions.expandThread(thread.id)
        return
      }

      case 'openFile':
        await openFileDiff(this.services, prKey, message.path, 'auto')
        return

      case 'submitReview':
        await vscode.commands.executeCommand('ghPrReview.submitReview', prKey)
        return

      case 'reply': {
        const body = message.body.trim()
        if (!body) return
        await this.run(`thread:${message.threadId}`, 'Could not add the comment', async () => {
          await store.addComment(
            prKey,
            { kind: 'reply', threadId: message.threadId },
            body,
            message.mode,
          )
          this.send({ type: 'replied', threadId: message.threadId })
        })
        return
      }

      case 'setResolved':
        await this.run(
          `thread:${message.threadId}`,
          `Could not ${message.resolved ? 'resolve' : 'unresolve'} the conversation`,
          () => store.setThreadResolved(prKey, message.threadId, message.resolved),
        )
        return

      case 'editComment': {
        if (!message.body.trim()) return
        await this.run(`comment:${message.commentId}`, 'Could not save the comment', async () => {
          await store.editComment(prKey, message.commentId, message.body)
          this.send({ type: 'edited', commentId: message.commentId })
        })
        return
      }

      case 'deleteComment': {
        const comment = detail?.threads
          .flatMap((thread) => thread.comments)
          .find((item) => item.id === message.commentId)
        if (!comment) return
        // a pending comment is not published yet, so it goes without asking
        if (!comment.isPending) {
          const choice = await vscode.window.showWarningMessage(
            'Delete this comment?',
            { modal: true },
            'Delete',
          )
          if (choice !== 'Delete') return
        }
        await this.run(
          `comment:${comment.id}`,
          `Could not ${comment.isPending ? 'discard' : 'delete'} the comment`,
          () => store.deleteComment(prKey, comment.id),
        )
        return
      }

      case 'setKept': {
        const pending = new Set(
          detail?.threads
            .flatMap((thread) => thread.comments)
            .filter((comment) => comment.isPending)
            .map((comment) => comment.id),
        )
        for (const commentId of message.commentIds) {
          if (pending.has(commentId)) keptComments.setKept(prKey, commentId, message.kept)
        }
        return
      }

      case 'resolveRefs': {
        try {
          const resolved = await this.issueRefs.resolve(message.keys)
          this.send({
            type: 'issueRefs',
            refs: [...resolved].map(([key, info]) => ({ key, info })),
          })
        } catch {
          // the links stay as GitHub rendered them
        }
        return
      }
    }
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose()
  }
}
