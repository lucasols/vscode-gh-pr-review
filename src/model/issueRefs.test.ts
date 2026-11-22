import { expect, test, vi } from 'vitest'
import { ISSUE_REF_TTL_MS, IssueRefs } from './issueRefs'
import type { IssueRefInfo, PrRef } from './types'

function info(title: string): IssueRefInfo {
  return { kind: 'pullRequest', title, state: 'open', author: 'ana' }
}

function setup() {
  let now = 0
  const fetch = vi.fn((refs: readonly PrRef[]) =>
    Promise.resolve(
      refs.map((ref) => (ref.number === 404 ? undefined : info(`#${ref.number}`))),
    ),
  )
  const refs = new IssueRefs(fetch, () => now)
  return {
    refs,
    fetch,
    advance: (ms: number) => {
      now += ms
    },
  }
}

test('loads the references together, and leaves out the invalid keys', async () => {
  const { refs, fetch } = setup()

  const result = await refs.resolve(['o/r#1', 'o/r#2', 'not a key', 'o/r#1', 'o/r#404'])

  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0]?.[0].map((ref) => ref.number)).toEqual([1, 2, 404])
  expect([...result]).toEqual([
    ['o/r#1', info('#1')],
    ['o/r#2', info('#2')],
    ['o/r#404', undefined],
  ])
})

test('keeps what it loaded for a while, including the references not found', async () => {
  const { refs, fetch, advance } = setup()
  await refs.resolve(['o/r#1', 'o/r#404'])

  advance(ISSUE_REF_TTL_MS - 1)
  expect([...(await refs.resolve(['o/r#1', 'o/r#404']))]).toHaveLength(2)
  expect(fetch).toHaveBeenCalledTimes(1)

  advance(1)
  await refs.resolve(['o/r#1', 'o/r#3'])
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1]?.[0].map((ref) => ref.number)).toEqual([1, 3])
})

test('a reference that is loading is not loaded twice', async () => {
  const { refs, fetch } = setup()

  const [first, second] = await Promise.all([
    refs.resolve(['o/r#1']),
    refs.resolve(['o/r#1', 'o/r#2']),
  ])

  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1]?.[0].map((ref) => ref.number)).toEqual([2])
  expect(first.get('o/r#1')).toEqual(info('#1'))
  expect(second.get('o/r#1')).toEqual(info('#1'))
})

test('a failure is not kept, so that the next call tries again', async () => {
  const { refs, fetch } = setup()
  fetch.mockRejectedValueOnce(new Error('offline'))

  expect((await refs.resolve(['o/r#1'])).size).toBe(0)
  expect((await refs.resolve(['o/r#1'])).get('o/r#1')).toEqual(info('#1'))
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('clear loads every reference again', async () => {
  const { refs, fetch } = setup()
  await refs.resolve(['o/r#1'])

  refs.clear()
  await refs.resolve(['o/r#1'])

  expect(fetch).toHaveBeenCalledTimes(2)
})
