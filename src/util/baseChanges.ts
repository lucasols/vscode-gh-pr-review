import { diffArrays } from 'diff'
import { isBinaryText } from './changedLines'

/** A replacement of the lines `[start, end)` of the original version */
type Edit = { start: number; end: number; lines: string[]; side: 'ours' | 'base' }

function editsBetween(original: string[], changed: string[], side: Edit['side']): Edit[] {
  const edits: Edit[] = []
  let index = 0
  let edit: Edit | undefined

  for (const part of diffArrays(original, changed)) {
    if (!part.added && !part.removed) {
      if (edit) edits.push(edit)
      edit = undefined
      index += part.value.length
      continue
    }
    edit ??= { start: index, end: index, lines: [], side }
    if (part.added) {
      edit.lines.push(...part.value)
    } else {
      index += part.value.length
      edit.end = index
    }
  }
  if (edit) edits.push(edit)
  return edits
}

/** The lines `[start, end)` of the original version with the edits applied */
function applyEdits(
  original: readonly string[],
  start: number,
  end: number,
  edits: readonly Edit[],
): string[] {
  const lines: string[] = []
  let index = start
  for (const edit of edits) {
    lines.push(...original.slice(index, edit.start), ...edit.lines)
    index = edit.end
  }
  lines.push(...original.slice(index, end))
  return lines
}

/**
 * A version of a file with the changes that its base got applied, like a
 * merge of the base branch does. It is used for a file that was viewed before
 * the base branch was merged into the pull request: compared with the head
 * version, it shows only the changes of the pull request since then, not the
 * ones that came from the base branch.
 *
 * A change of the base that touches a change of the version is left out, so
 * the diff shows it as it would without this.
 */
export function applyBaseChanges(version: string, oldBase: string, newBase: string): string {
  if (oldBase === newBase) return version
  if (version === oldBase) return newBase
  if (isBinaryText(version) || isBinaryText(oldBase) || isBinaryText(newBase)) return version

  // the last element is the text after the last line break, so the line
  // breaks at the end of the file are merged like the other lines
  const original = oldBase.split('\n')
  const ours = editsBetween(original, version.split('\n'), 'ours')
  const base = editsBetween(original, newBase.split('\n'), 'base')
  const edits = [...ours, ...base].toSorted((a, b) => a.start - b.start || a.end - b.end)

  const lines: string[] = []
  let index = 0
  let i = 0
  while (i < edits.length) {
    const first = edits[i]
    if (!first) break
    // edits that overlap or touch each other are one group
    const group = [first]
    let end = first.end
    for (i++; i < edits.length; i++) {
      const next = edits[i]
      if (!next || next.start > end) break
      group.push(next)
      end = Math.max(end, next.end)
    }

    lines.push(...original.slice(index, first.start))
    const fromOurs = group.filter((edit) => edit.side === 'ours')
    // a group with a change of the version keeps the version
    const kept = fromOurs.length > 0 ? fromOurs : group
    lines.push(...applyEdits(original, first.start, end, kept))
    index = end
  }
  lines.push(...original.slice(index))
  return lines.join('\n')
}
