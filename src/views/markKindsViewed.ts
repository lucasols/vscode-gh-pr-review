import * as vscode from 'vscode'
import { z } from 'zod'
import {
  FILE_KIND_DESCRIPTIONS,
  FILE_KIND_LABELS,
  FILE_KINDS,
  fileKindsOf,
  type FileKind,
} from '../model/changeClassifier'
import type { Services } from '../services'
import { warnAboutLocalChanges } from './localChanges'

const LAST_PICKED_KEY = 'ghPrReview.markKindsViewed.picked'
const DEFAULT_PICKED: readonly FileKind[] = [
  'lockfile',
  'renameOnly',
  'importsOnly',
  'baseChangesOnly',
]
const MAX_LISTED_NAMES = 5

function isFileKind(value: string): value is FileKind {
  return FILE_KINDS.some((kind) => kind === value)
}

function lastPicked(services: Services): readonly FileKind[] {
  const parsed = z.array(z.string()).safeParse(services.context.globalState.get(LAST_PICKED_KEY))
  return parsed.success ? parsed.data.filter(isFileKind) : DEFAULT_PICKED
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

type KindItem = vscode.QuickPickItem & { fileKind: FileKind; paths: string[] }

/** The unviewed files of the pull request, by kind */
async function unviewedByKind(
  services: Services,
  prKey: string,
): Promise<Map<FileKind, string[]>> {
  const { store, classifier } = services
  const byKind = new Map<FileKind, string[]>()
  const detail = store.getDetail(prKey)
  if (!detail) return byKind

  const baselines = store.getBaselines(prKey)
  const unviewed = detail.files.filter((file) => file.viewedState !== 'VIEWED')
  const changes = await Promise.all(
    unviewed.map((file) => classifier.classifyNow(detail, file, baselines[file.path])),
  )
  unviewed.forEach((file, index) => {
    const change = changes[index]
    if (change === undefined) return
    for (const kind of fileKindsOf(file.path, change)) {
      byKind.set(kind, [...(byKind.get(kind) ?? []), file.path])
    }
  })
  return byKind
}

/**
 * Asks which kinds of files to mark as viewed, e.g. lockfiles and tests, and
 * marks the unviewed files of these kinds.
 */
export async function markKindsViewed(services: Services, prKey: string): Promise<void> {
  const { store, context } = services

  const byKind = await vscode.window.withProgress(
    { location: { viewId: 'ghPrReview.changes' } },
    () => unviewedByKind(services, prKey),
  )

  const picked = lastPicked(services)
  const items: KindItem[] = []
  for (const kind of FILE_KINDS) {
    const paths = byKind.get(kind)
    if (!paths || paths.length === 0) continue
    const names = paths.slice(0, MAX_LISTED_NAMES).map(fileName)
    if (paths.length > MAX_LISTED_NAMES) names.push(`+${paths.length - MAX_LISTED_NAMES} more`)
    items.push({
      fileKind: kind,
      paths,
      label: FILE_KIND_LABELS[kind],
      description: `${paths.length} ${paths.length === 1 ? 'file' : 'files'} · ${FILE_KIND_DESCRIPTIONS[kind]}`,
      detail: names.join(', '),
      picked: picked.includes(kind),
    })
  }

  if (items.length === 0) {
    void vscode.window.showInformationMessage(
      'No unviewed file is a lockfile, a rename, an import change, a test or a story.',
    )
    return
  }

  const chosen = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: 'Mark as Viewed',
    placeHolder: 'The kinds of files to mark as viewed',
  })
  if (!chosen) return
  // the kinds that are not offered this time keep their last choice
  const offered = new Set(items.map((item) => item.fileKind))
  await context.globalState.update(LAST_PICKED_KEY, [
    ...picked.filter((kind) => !offered.has(kind)),
    ...chosen.map((item) => item.fileKind),
  ])

  const paths = [...new Set(chosen.flatMap((item) => item.paths))]
  if (paths.length === 0) return
  void warnAboutLocalChanges(services, prKey, paths)
  await store.setViewed(prKey, paths, true)
  void vscode.window.setStatusBarMessage(
    `Marked ${paths.length} ${paths.length === 1 ? 'file' : 'files'} as viewed`,
    5000,
  )
}
