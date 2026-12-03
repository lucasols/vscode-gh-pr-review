import { expect, test } from 'vitest'
import { isStoryFile, isTestFile } from './fileKinds'

test('recognizes test files in any folder', () => {
  expect(isTestFile('a.test.ts')).toBe(true)
  expect(isTestFile('src/model/prStore.test.ts')).toBe(true)
  expect(isTestFile('src/Button.test.tsx')).toBe(true)
  expect(isTestFile('src/api.test.e2e.ts')).toBe(true)
})

test('recognizes story files in any folder', () => {
  expect(isStoryFile('Button.stories.tsx')).toBe(true)
  expect(isStoryFile('src/ui/Button.stories.ts')).toBe(true)
  expect(isStoryFile('src/ui/Button.stories.mdx')).toBe(true)
})

test('does not match names that only contain the word', () => {
  expect(isTestFile('src/test.ts')).toBe(false)
  expect(isTestFile('src/test/a.ts')).toBe(false)
  expect(isTestFile('src/a.test')).toBe(false)
  expect(isTestFile('src/a.tests.ts')).toBe(false)
  expect(isTestFile('src/.test.ts')).toBe(false)
  expect(isStoryFile('src/stories.ts')).toBe(false)
  expect(isStoryFile('src/stories/Button.tsx')).toBe(false)
  expect(isStoryFile('src/Button.story.tsx')).toBe(false)
})
