import { describe, expect, test } from 'vitest'
import { applyBaseChanges } from './baseChanges'

const text = (...lines: string[]) => `${lines.join('\n')}\n`

describe('applyBaseChanges', () => {
  const oldBase = text('a', 'b', 'c', 'd', 'e', 'f', 'g')

  test('applies the changes of the base that the version did not touch', () => {
    const viewed = text('a', 'B (pr)', 'c', 'd', 'e', 'f', 'g')
    const newBase = text('a', 'b', 'c', 'd', 'e', 'F (base)', 'g', 'h (base)')

    expect(applyBaseChanges(viewed, oldBase, newBase)).toBe(
      text('a', 'B (pr)', 'c', 'd', 'e', 'F (base)', 'g', 'h (base)'),
    )
  })

  test('keeps the version where the base changed the same lines', () => {
    const viewed = text('a', 'b', 'c', 'D (pr)', 'e', 'f', 'g')
    const newBase = text('a', 'b', 'c', 'D (base)', 'e', 'f', 'G (base)')

    expect(applyBaseChanges(viewed, oldBase, newBase)).toBe(
      text('a', 'b', 'c', 'D (pr)', 'e', 'f', 'G (base)'),
    )
  })

  test('keeps the version where a change of the base touches one of it', () => {
    const viewed = text('a', 'b', 'C (pr)', 'd', 'e', 'f', 'g')
    const newBase = text('a', 'b', 'c', 'D (base)', 'e', 'f', 'g')

    expect(applyBaseChanges(viewed, oldBase, newBase)).toBe(viewed)
  })

  test('applies insertions and deletions of the base', () => {
    const viewed = text('a', 'b', 'C (pr)', 'd', 'e', 'f', 'g')
    const newBase = text('new (base)', 'a', 'b', 'c', 'd', 'f', 'g')

    expect(applyBaseChanges(viewed, oldBase, newBase)).toBe(
      text('new (base)', 'a', 'b', 'C (pr)', 'd', 'f', 'g'),
    )
  })

  test('a version without changes becomes the new base', () => {
    const newBase = text('a', 'b', 'C (base)', 'd', 'e', 'f', 'g')
    expect(applyBaseChanges(oldBase, oldBase, newBase)).toBe(newBase)
  })

  test('returns the version when the base did not change', () => {
    const viewed = text('x')
    expect(applyBaseChanges(viewed, oldBase, oldBase)).toBe(viewed)
  })

  test('a file that is new in the pull request stays the same', () => {
    const viewed = text('x', 'y')
    expect(applyBaseChanges(viewed, '', '')).toBe(viewed)
  })

  test('keeps the line breaks of the files', () => {
    const viewed = 'a\r\nB (pr)\r\nc\r\n'
    const newBase = 'a\r\nb\r\nC (base)\r\n'
    expect(applyBaseChanges(viewed, 'a\r\nb\r\nc\r\n', newBase)).toBe(viewed)

    const far = 'a\r\nb\r\nc\r\nd\r\nE (base)\r\n'
    expect(applyBaseChanges('A (pr)\r\nb\r\nc\r\nd\r\ne\r\n', 'a\r\nb\r\nc\r\nd\r\ne\r\n', far)).toBe(
      'A (pr)\r\nb\r\nc\r\nd\r\nE (base)\r\n',
    )
  })

  test('leaves binary files alone', () => {
    const viewed = 'a\u0000b'
    expect(applyBaseChanges(viewed, 'a\u0000', 'b\u0000')).toBe(viewed)
  })
})
