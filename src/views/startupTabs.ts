import * as vscode from 'vscode'
import { docRefPrKey } from '../content/docRef'
import { fromDocUri } from '../content/ghprFs'
import { logInfo, logWarn } from '../log'
import type { PrStore } from '../model/prStore'
import {
  isUnrelatedTab,
  overviewNumber,
  stackedChangesNumber,
  type TabPrs,
} from '../model/prTabs'
import { OVERVIEW_VIEW_TYPE, type OverviewPanels } from './overviewPanel'

/** After this, the tabs belong to the new session, so they are left alone */
const GIVE_UP_MS = 60_000

function allTabs(): vscode.Tab[] {
  return vscode.window.tabGroups.all.flatMap((group) => group.tabs)
}

/** Identifies a tab across the events, since the objects of the API can be replaced */
function tabId(tab: vscode.Tab): string {
  const { input } = tab
  if (input instanceof vscode.TabInputText) return `text:${input.uri.toString()}`
  if (input instanceof vscode.TabInputTextDiff) {
    return `diff:${input.original.toString()}|${input.modified.toString()}`
  }
  if (input instanceof vscode.TabInputWebview) return `webview:${input.viewType}:${tab.label}`
  return `other:${tab.label}`
}

function tabPrs(tab: vscode.Tab): TabPrs {
  const { input } = tab
  const uris =
    input instanceof vscode.TabInputText ? [input.uri]
    : input instanceof vscode.TabInputTextDiff ? [input.original, input.modified]
    : []
  const keys = uris.flatMap((uri) => {
    const ref = fromDocUri(uri)
    return ref ? [docRefPrKey(ref)] : []
  })

  // the overview and the stacked changes tell the pull request only in their title
  let number: number | undefined
  if (input instanceof vscode.TabInputWebview && input.viewType.endsWith(OVERVIEW_VIEW_TYPE)) {
    number = overviewNumber(tab.label)
  } else if (input === undefined) {
    number = stackedChangesNumber(tab.label)
  }
  return { keys, numbers: number === undefined ? [] : [number] }
}

/**
 * Closes the tabs that VS Code restored from the last session and that show a
 * pull request which is not the one of a current branch. It runs once, as
 * soon as the pull requests of the branches are known, so a branch that was
 * switched while the window was closed waits until its pull request is found.
 */
export function closeUnrelatedRestoredTabs(
  store: PrStore,
  panels: OverviewPanels,
): vscode.Disposable {
  const restored = new Set(allTabs().map(tabId))
  const subscriptions: vscode.Disposable[] = []
  let done = false

  const finish = () => {
    if (done) return
    done = true
    clearTimeout(timer)
    for (const subscription of subscriptions.splice(0)) subscription.dispose()
  }

  const tryClose = () => {
    if (done) return
    const related = store.getKnownBranchPrKeys()
    if (!related) return
    finish()

    void close(related)
  }

  const close = async (related: readonly string[]) => {
    const unrelated = allTabs().filter(
      (tab) => restored.has(tabId(tab)) && isUnrelatedTab(tabPrs(tab), related),
    )
    if (unrelated.length > 0) {
      const labels = unrelated.map((tab) => tab.label).join(', ')
      logInfo(`Closing the restored tabs of pull requests of other branches: ${labels}`)
      try {
        const closed = await vscode.window.tabGroups.close(unrelated, true)
        if (!closed) logWarn('VS Code did not close all of them')
      } catch (error) {
        logWarn(`Could not close them: ${String(error)}`)
      }
    }

    // the overview that VS Code restored can stay open after `close`
    const disposed = panels.closeUnrelated(related)
    if (disposed > 0) logInfo(`Closed ${disposed} restored overviews of other branches`)
  }

  const timer = setTimeout(finish, GIVE_UP_MS)
  if (restored.size === 0) {
    finish()
  } else {
    subscriptions.push(store.onDidChangeLists(tryClose), store.onDidChangeStatus(tryClose))
    tryClose()
  }
  return { dispose: finish }
}
