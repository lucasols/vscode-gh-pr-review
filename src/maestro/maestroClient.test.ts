import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  focusMaestroCard,
  MaestroNotifier,
  maestroSocketPath,
  sendToMaestro,
  type MaestroResult,
} from './maestroClient'

describe('maestroSocketPath', () => {
  test('is in the application support folder of Maestro', () => {
    expect(maestroSocketPath({}, '/Users/me')).toBe(
      '/Users/me/Library/Application Support/Maestro/maestro.sock',
    )
  })

  test('MAESTRO_SOCKET overrides it', () => {
    expect(maestroSocketPath({ MAESTRO_SOCKET: '/tmp/dev.sock' }, '/Users/me')).toBe(
      '/tmp/dev.sock',
    )
  })
})

describe('sendToMaestro', () => {
  let dir: string | undefined
  let server: Server | undefined

  afterEach(() => {
    server?.close()
    server = undefined
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = undefined
  })

  async function serve(answer: (request: unknown) => string | undefined): Promise<string> {
    dir = mkdtempSync(join(tmpdir(), 'maestro-'))
    const path = join(dir, 's.sock')
    const started = createServer((socket) => {
      let buffer = ''
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8')
        const end = buffer.indexOf('\n')
        if (end === -1) return
        const reply = answer(JSON.parse(buffer.slice(0, end)))
        if (reply !== undefined) socket.write(`${reply}\n`)
      })
    })
    server = started
    await new Promise<void>((resolve) => started.listen(path, resolve))
    return path
  }

  test('sends the request as one line and reads the answer', async () => {
    const requests: unknown[] = []
    const path = await serve((request) => {
      requests.push(request)
      return JSON.stringify({ id: 1, ok: true, result: {} })
    })

    const result = await sendToMaestro(path, 'pr.refresh', { pr: 'acme/app#3' })

    expect(result).toEqual({ ok: true, result: {} })
    expect(requests).toEqual([{ id: 1, method: 'pr.refresh', params: { pr: 'acme/app#3' } }])
  })

  test('reports the error of Maestro', async () => {
    const path = await serve(() =>
      JSON.stringify({ id: 1, ok: false, error: { code: 'invalid_params', message: 'bad pr' } }),
    )

    expect(await sendToMaestro(path, 'pr.refresh', {})).toEqual({
      ok: false,
      notRunning: false,
      message: 'bad pr',
    })
  })

  test('is not running when there is no socket', async () => {
    dir = mkdtempSync(join(tmpdir(), 'maestro-'))

    expect(await sendToMaestro(join(dir, 'none.sock'), 'pr.refresh', {})).toEqual({
      ok: false,
      notRunning: true,
    })
  })

  test('gives up when Maestro does not answer', async () => {
    const path = await serve(() => undefined)

    expect(await sendToMaestro(path, 'pr.refresh', {}, 50)).toEqual({
      ok: false,
      notRunning: false,
      message: 'Maestro did not answer',
    })
  })
})

describe('MaestroNotifier', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  function setup(result: MaestroResult = { ok: true }) {
    const sent: unknown[] = []
    const logs: string[] = []
    const notifier = new MaestroNotifier({
      send: (method, params) => {
        sent.push({ method, params })
        return Promise.resolve(result)
      },
      log: (message) => logs.push(message),
      delayMs: 100,
    })
    return { notifier, sent, logs }
  }

  test('a burst of changes makes one request per pull request', async () => {
    vi.useFakeTimers()
    const { notifier, sent } = setup()

    notifier.changed('acme/app#3')
    notifier.changed('acme/app#3')
    notifier.changed('acme/lib#7')
    await vi.advanceTimersByTimeAsync(99)
    expect(sent).toEqual([])
    notifier.changed('acme/app#3')
    await vi.advanceTimersByTimeAsync(100)

    expect(sent).toEqual([
      { method: 'pr.refresh', params: { pr: 'acme/app#3' } },
      { method: 'pr.refresh', params: { pr: 'acme/lib#7' } },
    ])
  })

  test('says nothing when Maestro is not running', async () => {
    const { notifier, logs } = setup({ ok: false, notRunning: true })

    notifier.changed('acme/app#3')
    await notifier.flush()

    expect(logs).toEqual([])
  })

  test('logs the other failures', async () => {
    const { notifier, logs } = setup({ ok: false, notRunning: false, message: 'boom' })

    notifier.changed('acme/app#3')
    await notifier.flush()

    expect(logs).toEqual(['Could not tell Maestro that acme/app#3 changed: boom'])
  })
})

describe('focusMaestroCard', () => {
  const PR = { url: 'https://github.com/acme/app/pull/3', headRefName: 'feature/x' }

  function setup(answers: Record<string, MaestroResult>) {
    const sent: unknown[] = []
    const send = (method: string, params: Record<string, unknown>): Promise<MaestroResult> => {
      sent.push({ method, params })
      return Promise.resolve(
        answers[method] ?? { ok: false, notRunning: false, message: `no ${method}` },
      )
    }
    return { sent, send }
  }

  function prList(featureId: string | null): MaestroResult {
    return {
      ok: true,
      result: {
        pullRequests: [
          { url: 'https://github.com/acme/app/pull/2', project: 'app', featureId: 'other' },
          { url: 'https://github.com/Acme/App/pull/3', project: 'app', featureId },
        ],
      },
    }
  }

  function featureList(
    workspaces: { id: string; project: string; branch: string }[],
  ): MaestroResult {
    return {
      ok: true,
      result: {
        features: [
          { id: 'other', workspaces: [{ id: 'w0', project: 'app', branch: 'feature/x' }] },
          { id: 'f1', workspaces },
        ],
      },
    }
  }

  test('selects the workspace of the feature that has the pull request', async () => {
    const { sent, send } = setup({
      'pr.list': prList('f1'),
      'feature.list': featureList([
        { id: 'w1', project: 'api', branch: 'feature/x' },
        { id: 'w2', project: 'app', branch: 'feature/x' },
      ]),
      'workspace.select': { ok: true, result: {} },
    })

    expect(await focusMaestroCard(send, PR)).toEqual({ kind: 'focused' })
    expect(sent).toEqual([
      { method: 'pr.list', params: {} },
      { method: 'feature.list', params: { state: 'active' } },
      { method: 'workspace.select', params: { workspaceId: 'w2' } },
    ])
  })

  test('prefers the workspace on the branch of the pull request', async () => {
    const { sent, send } = setup({
      'pr.list': prList('f1'),
      'feature.list': featureList([
        { id: 'w1', project: 'app', branch: 'main' },
        { id: 'w2', project: 'app', branch: 'feature/x' },
      ]),
      'workspace.select': { ok: true, result: {} },
    })

    await focusMaestroCard(send, PR)

    expect(sent.at(-1)).toEqual({ method: 'workspace.select', params: { workspaceId: 'w2' } })
  })

  test('starts nothing when no feature has the pull request', async () => {
    const { sent, send } = setup({ 'pr.list': prList(null) })

    expect(await focusMaestroCard(send, PR)).toEqual({ kind: 'noCard' })
    expect(sent).toEqual([{ method: 'pr.list', params: {} }])
  })

  test('leaves a sleeping feature asleep', async () => {
    const { sent, send } = setup({
      'pr.list': prList('asleep'),
      'feature.list': featureList([{ id: 'w1', project: 'app', branch: 'feature/x' }]),
    })

    expect(await focusMaestroCard(send, PR)).toEqual({ kind: 'noCard' })
    expect(sent).toHaveLength(2)
  })

  test('tells when Maestro is not running', async () => {
    const { send } = setup({ 'pr.list': { ok: false, notRunning: true } })

    expect(await focusMaestroCard(send, PR)).toEqual({ kind: 'notRunning' })
  })

  test('reports the failure of Maestro', async () => {
    const { send } = setup({
      'pr.list': prList('f1'),
      'feature.list': featureList([{ id: 'w1', project: 'app', branch: 'feature/x' }]),
      'workspace.select': { ok: false, notRunning: false, message: 'boom' },
    })

    expect(await focusMaestroCard(send, PR)).toEqual({ kind: 'failed', message: 'boom' })
  })

  test('rejects an answer that it does not understand', async () => {
    const { send } = setup({ 'pr.list': { ok: true, result: { pullRequests: 'x' } } })

    expect(await focusMaestroCard(send, PR)).toEqual({
      kind: 'failed',
      message: 'Maestro sent an invalid answer',
    })
  })
})
