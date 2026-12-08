import { connect } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { parsePrKey } from '../model/types'

/**
 * Maestro (a macOS app that runs coding agents) shows the pull requests of its
 * branches and polls them every few minutes. Telling it which pull request
 * the user just changed here makes the change show there at once.
 */

export function maestroSocketPath(
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
): string {
  const override = env.MAESTRO_SOCKET
  if (override) return override
  return join(home, 'Library', 'Application Support', 'Maestro', 'maestro.sock')
}

export type MaestroResult =
  | { ok: true }
  | { ok: false; notRunning: true }
  | { ok: false; notRunning: false; message: string }

const responseSchema = z.object({
  ok: z.boolean(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
})

/** Sends one request on the control socket of Maestro (one JSON object per line) */
export function sendToMaestro(
  socketPath: string,
  method: string,
  params: Record<string, unknown>,
  timeoutMs = 3000,
): Promise<MaestroResult> {
  return new Promise((resolve) => {
    const socket = connect(socketPath)
    let buffer = ''
    let settled = false
    const finish = (result: MaestroResult) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(result)
    }

    socket.setTimeout(timeoutMs, () =>
      finish({ ok: false, notRunning: false, message: 'Maestro did not answer' }),
    )
    socket.on('connect', () => {
      socket.write(`${JSON.stringify({ id: 1, method, params })}\n`)
    })
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      const end = buffer.indexOf('\n')
      if (end === -1) return
      const parsed = responseSchema.safeParse(safeJson(buffer.slice(0, end)))
      if (!parsed.success) {
        finish({ ok: false, notRunning: false, message: 'Maestro sent an invalid answer' })
      } else if (parsed.data.ok) {
        finish({ ok: true })
      } else {
        finish({
          ok: false,
          notRunning: false,
          message: parsed.data.error?.message ?? 'Maestro refused the request',
        })
      }
    })
    socket.on('error', (error) => {
      // no socket file, or one left by an app that quit
      const code = 'code' in error ? error.code : undefined
      if (code === 'ENOENT' || code === 'ECONNREFUSED') finish({ ok: false, notRunning: true })
      else finish({ ok: false, notRunning: false, message: error.message })
    })
    socket.on('close', () =>
      finish({ ok: false, notRunning: false, message: 'Maestro closed the connection' }),
    )
  })
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export type MaestroNotifierDeps = {
  send: (method: string, params: Record<string, unknown>) => Promise<MaestroResult>
  log: (message: string) => void
  delayMs?: number
}

/**
 * Asks Maestro to refetch the pull requests that changed here. Changes that
 * come in a burst, like files marked as viewed one after the other, make a
 * single request per pull request.
 */
export class MaestroNotifier {
  private readonly pending = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly deps: MaestroNotifierDeps) {}

  changed(key: string): void {
    this.pending.add(key)
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.deps.delayMs ?? 1500)
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    const keys = [...this.pending]
    this.pending.clear()
    await Promise.all(
      keys.map(async (key) => {
        const ref = parsePrKey(key)
        if (!ref) return
        const result = await this.deps.send('pr.refresh', {
          pr: `${ref.owner}/${ref.name}#${ref.number}`,
        })
        if (!result.ok && !result.notRunning) {
          this.deps.log(`Could not tell Maestro that ${key} changed: ${result.message}`)
        }
      }),
    )
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    this.pending.clear()
  }
}
