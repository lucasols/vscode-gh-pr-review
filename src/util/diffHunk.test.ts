import { describe, expect, test } from 'vitest'
import { hunkSnippet, parseDiffHunk } from './diffHunk'

const HUNK = [
  '@@ -10,6 +10,8 @@ function example() {',
  ' const a = 1',
  ' const b = 2',
  '-const c = 3',
  '+const c = 4',
  '+const d = 5',
  ' const e = 6',
  '+const f = 7',
].join('\n')

describe('parseDiffHunk', () => {
  test('numbers the lines of both versions', () => {
    expect(parseDiffHunk(HUNK)).toEqual([
      { kind: 'context', oldLine: 10, newLine: 10, text: 'const a = 1' },
      { kind: 'context', oldLine: 11, newLine: 11, text: 'const b = 2' },
      { kind: 'del', oldLine: 12, newLine: undefined, text: 'const c = 3' },
      { kind: 'add', oldLine: undefined, newLine: 12, text: 'const c = 4' },
      { kind: 'add', oldLine: undefined, newLine: 13, text: 'const d = 5' },
      { kind: 'context', oldLine: 13, newLine: 14, text: 'const e = 6' },
      { kind: 'add', oldLine: undefined, newLine: 15, text: 'const f = 7' },
    ])
  })

  test('skips the marker of a missing newline and what is before the header', () => {
    const lines = parseDiffHunk('garbage\n@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b')
    expect(lines.map((line) => `${line.kind}:${line.text}`)).toEqual(['del:a', 'add:b'])
  })
})

describe('hunkSnippet', () => {
  const texts = (lines: { text: string }[]) => lines.map((line) => line.text)

  test('is empty without a hunk', () => {
    expect(hunkSnippet(undefined, { side: 'RIGHT', line: 1, startLine: undefined })).toEqual([])
  })

  test('shows the last lines up to the line of the thread', () => {
    const snippet = hunkSnippet(HUNK, { side: 'RIGHT', line: 15, startLine: undefined })
    expect(texts(snippet)).toEqual(['const c = 4', 'const d = 5', 'const e = 6', 'const f = 7'])
  })

  test('ends at the line of the thread when the hunk goes on', () => {
    const snippet = hunkSnippet(HUNK, { side: 'LEFT', line: 12, startLine: undefined })
    expect(texts(snippet)).toEqual(['const a = 1', 'const b = 2', 'const c = 3'])
  })

  test('shows every line that the thread spans', () => {
    const snippet = hunkSnippet(HUNK, { side: 'RIGHT', line: 15, startLine: 10 })
    expect(snippet).toHaveLength(7)
    expect(snippet[0]?.text).toBe('const a = 1')
  })

  test('limits a long span to its last lines', () => {
    const snippet = hunkSnippet(
      HUNK,
      { side: 'RIGHT', line: 15, startLine: 10 },
      { min: 2, max: 3 },
    )
    expect(texts(snippet)).toEqual(['const d = 5', 'const e = 6', 'const f = 7'])
  })

  test('shows the end of the hunk when the line is not in it', () => {
    const snippet = hunkSnippet(HUNK, { side: 'RIGHT', line: 99, startLine: undefined })
    expect(texts(snippet).at(-1)).toBe('const f = 7')
    expect(snippet).toHaveLength(4)
  })
})
