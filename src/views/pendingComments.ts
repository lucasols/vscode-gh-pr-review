import * as vscode from 'vscode'
import type { Services } from '../services'
import { errorMessage } from '../util/async'

/**
 * Before a review is submitted, asks what to do with the pending comments that
 * were neither kept nor discarded. Returns false when the submit is cancelled.
 */
export async function settleUnkeptComments(
  services: Services,
  prKey: string,
): Promise<boolean> {
  const { store, keptComments } = services
  const detail = store.getDetail(prKey)
  if (!detail) return true
  const unkept = keptComments.unkept(prKey, detail)
  if (unkept.length === 0) return true

  const count =
    unkept.length === 1 ? '1 pending comment is' : `${unkept.length} pending comments are`
  const DISCARD = 'Discard Them'
  const PUBLISH = 'Publish Them Too'
  const choice = await vscode.window.showWarningMessage(
    `${count} not kept yet.`,
    {
      modal: true,
      detail: 'Keep or discard each pending comment before submitting the review.',
    },
    DISCARD,
    PUBLISH,
  )
  if (choice === PUBLISH) return true
  if (choice !== DISCARD) return false

  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Discarding comments…' },
      async () => {
        for (const comment of unkept) await store.deleteComment(prKey, comment.id)
      },
    )
    return true
  } catch (error) {
    void vscode.window.showErrorMessage(
      `Could not discard the comments: ${errorMessage(error)}`,
    )
    return false
  }
}
