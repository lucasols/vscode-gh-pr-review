export type HunkLine = {
  kind: 'add' | 'del' | 'context'
  /** The line in the base version. Not set for an added line */
  oldLine: number | undefined
  /** The line in the head version. Not set for a removed line */
  newLine: number | undefined
  text: string
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/

/** The lines of a hunk of a unified diff, with their numbers in both versions */
export function parseDiffHunk(hunk: string): HunkLine[] {
  const lines: HunkLine[] = []
  let oldLine: number | undefined
  let newLine: number | undefined

  for (const raw of hunk.split('\n')) {
    const header = HUNK_HEADER.exec(raw)
    if (header) {
      oldLine = Number(header[1])
      newLine = Number(header[2])
      continue
    }
    if (oldLine === undefined || newLine === undefined) continue
    // `\ No newline at end of file`
    if (raw.startsWith('\\')) continue

    const text = raw.slice(1)
    if (raw.startsWith('+')) {
      lines.push({ kind: 'add', oldLine: undefined, newLine, text })
      newLine++
    } else if (raw.startsWith('-')) {
      lines.push({ kind: 'del', oldLine, newLine: undefined, text })
      oldLine++
    } else {
      lines.push({ kind: 'context', oldLine, newLine, text })
      oldLine++
      newLine++
    }
  }
  return lines
}

/**
 * The lines of the diff that a review thread is about: the lines that it
 * spans, or the last ones before its line when it is on one line. GitHub
 * sends the hunk from its header to the line of the thread.
 */
export function hunkSnippet(
  hunk: string | undefined,
  target: {
    side: 'LEFT' | 'RIGHT'
    line: number | undefined
    startLine: number | undefined
  },
  limits: { min: number; max: number } = { min: 4, max: 20 },
): HunkLine[] {
  if (!hunk) return []
  const lines = parseDiffHunk(hunk)
  const numberOf = (line: HunkLine) => (target.side === 'RIGHT' ? line.newLine : line.oldLine)
  const lastIndexOf = (number: number | undefined, before: number) => {
    if (number === undefined) return -1
    for (let index = before - 1; index >= 0; index--) {
      const line = lines[index]
      if (line && numberOf(line) === number) return index
    }
    return -1
  }

  const lineIndex = lastIndexOf(target.line, lines.length)
  const end = lineIndex === -1 ? lines.length : lineIndex + 1
  const startIndex = lastIndexOf(target.startLine, end)

  let first = end - limits.min
  if (startIndex !== -1) first = Math.min(first, startIndex)
  first = Math.max(first, end - limits.max, 0)
  return lines.slice(first, end)
}
