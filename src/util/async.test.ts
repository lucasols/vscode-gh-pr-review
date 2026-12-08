import { describe, expect, test } from 'vitest'
import { SerialTask, TaskQueue, chunk, sleep } from './async'

describe('SerialTask', () => {
  test('never overlaps and queues a single extra run', async () => {
    let active = 0
    let maxActive = 0
    let runs = 0
    const task = new SerialTask(async () => {
      active++
      maxActive = Math.max(maxActive, active)
      runs++
      await sleep(5)
      active--
    })

    await Promise.all([task.run(), task.run(), task.run(), task.run()])

    expect(maxActive).toBe(1)
    expect(runs).toBe(2)
  })

  test('a request made during a run resolves after a run that started later', async () => {
    const started: number[] = []
    const finished: number[] = []
    let n = 0
    const task = new SerialTask(async () => {
      const id = ++n
      started.push(id)
      await sleep(5)
      finished.push(id)
    })

    const first = task.run()
    const second = task.run()
    await second
    await first

    expect(started).toEqual([1, 2])
    expect(finished).toEqual([1, 2])
  })

  test('keeps working after a failed run', async () => {
    let fail = true
    let runs = 0
    const task = new SerialTask(async () => {
      runs++
      await sleep(1)
      if (fail) throw new Error('boom')
    })

    await expect(task.run()).rejects.toThrow('boom')
    fail = false
    await task.run()
    expect(runs).toBe(2)
    expect(task.isRunning).toBe(false)
  })
})

describe('TaskQueue', () => {
  test('runs the tasks one after another, in order', async () => {
    const queue = new TaskQueue()
    const events: string[] = []
    const task = (name: string, ms: number) => async () => {
      events.push(`start ${name}`)
      await sleep(ms)
      events.push(`end ${name}`)
      return name
    }

    const results = await Promise.all([queue.run(task('a', 10)), queue.run(task('b', 1))])

    expect(results).toEqual(['a', 'b'])
    expect(events).toEqual(['start a', 'end a', 'start b', 'end b'])
  })

  test('a failed task does not stop the next ones', async () => {
    const queue = new TaskQueue()
    const failed = queue.run(() => Promise.reject(new Error('boom')))
    const next = queue.run(() => Promise.resolve('next'))

    await expect(failed).rejects.toThrow('boom')
    await expect(next).resolves.toBe('next')
  })

  test('idle waits for the tasks added before it, and never rejects', async () => {
    const queue = new TaskQueue()
    let ended = false
    void queue
      .run(async () => {
        await sleep(5)
        ended = true
        throw new Error('boom')
      })
      .catch(() => undefined)

    await queue.idle()
    expect(ended).toBe(true)
  })
})

test('chunk splits a list', () => {
  expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  expect(chunk([], 2)).toEqual([])
})
