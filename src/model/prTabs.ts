import { parsePrKey } from './types'

/**
 * The pull requests that a tab shows. Some tabs tell only the number, in
 * their title: the overview and the stacked changes.
 */
export type TabPrs = { keys: readonly string[]; numbers: readonly number[] }

// VS Code appends the number of files to the title of the tab
const STACKED_TITLE = /^(?:All|Unviewed) Changes in (.+?)(?: \([^()]*\))?$/
const NUMBER_PREFIX = /^#(\d+)(?:\s|$)/

/** `#12` or `#12 › src/folder`, from the title of a tab of stacked changes */
export function stackedChangesScope(title: string): string | undefined {
  return STACKED_TITLE.exec(title)?.[1]
}

/** The number of the pull request of a tab of stacked changes */
export function stackedChangesNumber(title: string): number | undefined {
  const scope = stackedChangesScope(title)
  return scope === undefined ? undefined : overviewNumber(scope)
}

/** The number of the pull request of an overview tab, whose title is `#12 Title` */
export function overviewNumber(title: string): number | undefined {
  const match = NUMBER_PREFIX.exec(title)
  return match ? Number(match[1]) : undefined
}

/**
 * True when a tab shows only pull requests that are not related. A tab that
 * shows none is not a tab of a pull request, so it is never unrelated.
 */
export function isUnrelatedTab(prs: TabPrs, related: readonly string[]): boolean {
  if (prs.keys.length === 0 && prs.numbers.length === 0) return false
  if (prs.keys.some((key) => related.includes(key))) return false
  const numbers = new Set(related.map((key) => parsePrKey(key)?.number))
  return !prs.numbers.some((number) => numbers.has(number))
}
