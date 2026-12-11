import * as vscode from 'vscode'
import { focusMaestroCard, maestroSocketPath, sendToMaestro } from '../maestro/maestroClient'
import type { PrStore } from '../model/prStore'

/** Shows the card of the pull request in Maestro, when it has one that is open */
export async function focusInMaestro(store: PrStore, prKey: string): Promise<void> {
  const summary = store.findSummary(prKey)
  if (!summary) return

  const result = await focusMaestroCard(
    (method, params, timeoutMs) => sendToMaestro(maestroSocketPath(), method, params, timeoutMs),
    summary,
  )
  switch (result.kind) {
    case 'focused':
      return
    case 'noCard':
      void vscode.window.showInformationMessage(
        `Maestro has no open card for pull request #${summary.number}.`,
      )
      return
    case 'notRunning':
      void vscode.window.showWarningMessage('Maestro is not running.')
      return
    case 'failed':
      void vscode.window.showErrorMessage(`Could not focus Maestro: ${result.message}`)
      return
  }
}
