import { describe, expect, test } from 'vitest'
import {
  isUnrelatedTab,
  overviewNumber,
  stackedChangesNumber,
  stackedChangesScope,
} from './prTabs'

describe('titles', () => {
  test('the scope of stacked changes', () => {
    expect(stackedChangesScope('All Changes in #12')).toBe('#12')
    expect(stackedChangesScope('Unviewed Changes in #12 › src/views (3 files)')).toBe(
      '#12 › src/views',
    )
    expect(stackedChangesScope('main.ts')).toBeUndefined()
  })

  test('the number of the pull request', () => {
    expect(stackedChangesNumber('All Changes in #12 (4 files)')).toBe(12)
    expect(stackedChangesNumber('Unviewed Changes in #7 › src')).toBe(7)
    expect(stackedChangesNumber('All Changes in main')).toBeUndefined()
    expect(overviewNumber('#150 Add the builder agent')).toBe(150)
    expect(overviewNumber('#150')).toBe(150)
    expect(overviewNumber('#15a')).toBeUndefined()
    expect(overviewNumber('Settings')).toBeUndefined()
  })
})

describe('isUnrelatedTab', () => {
  const related = ['acme/app#150']

  test('a tab of another pull request is unrelated', () => {
    expect(isUnrelatedTab({ keys: ['acme/app#7'], numbers: [] }, related)).toBe(true)
    expect(isUnrelatedTab({ keys: [], numbers: [7] }, related)).toBe(true)
    expect(isUnrelatedTab({ keys: ['acme/app#7'], numbers: [] }, [])).toBe(true)
  })

  test('a tab of a related pull request is kept', () => {
    expect(isUnrelatedTab({ keys: ['acme/app#150'], numbers: [] }, related)).toBe(false)
    expect(isUnrelatedTab({ keys: [], numbers: [150] }, related)).toBe(false)
    expect(
      isUnrelatedTab({ keys: ['acme/app#7', 'acme/app#150'], numbers: [] }, related),
    ).toBe(false)
  })

  test('a number matches the related pull request of any repository', () => {
    expect(isUnrelatedTab({ keys: [], numbers: [150] }, ['acme/lib#150'])).toBe(false)
  })

  test('a tab that is not of a pull request is kept', () => {
    expect(isUnrelatedTab({ keys: [], numbers: [] }, related)).toBe(false)
    expect(isUnrelatedTab({ keys: [], numbers: [] }, [])).toBe(false)
  })
})
