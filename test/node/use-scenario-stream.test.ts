import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { useScenarioStream, type UseScenarioStreamReturn } from '../../app/composables/useScenarioStream'
import { ScenarioDataReceiver, type ScenarioProgress } from '~~/src/scenario'

// Each opened stream, for a test to write the server's events to
interface OpenedStream { send: (event: Partial<ScenarioProgress>) => void, end: () => void, signal: AbortSignal }
const opened: OpenedStream[] = []

vi.mock('../../app/composables/useOpenStream', () => ({
  useOpenStream: () => async (_endpoint: string, _body: unknown, signal: AbortSignal) => {
    let controller!: ReadableStreamDefaultController<Uint8Array>
    const stream = new ReadableStream<Uint8Array>({ start (c) { controller = c } })
    signal.addEventListener('abort', () => controller.error(new Error('aborted')))
    opened.push({
      send: event => controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n')),
      end: () => controller.close(),
      signal,
    })
    return stream
  },
}))
vi.mock('~/utils/paint', () => ({ afterPaint: async () => {} }))

describe('useScenarioStream running', () => {
  let scope: EffectScope
  let stream: UseScenarioStreamReturn

  beforeEach(() => {
    opened.length = 0
    vi.spyOn(console, 'log').mockImplementation(() => {})
    scope = effectScope()
    stream = scope.run(() => useScenarioStream('bff'))!
  })

  afterEach(() => {
    scope.stop()
    vi.restoreAllMocks()
  })

  function start () {
    const receiver = new ScenarioDataReceiver({ onProgress: p => stream.foldProgress(p) })
    return stream.run(receiver, 'scenario', {})
  }

  it('stays on through a failed request, until the run ends', async () => {
    expect(stream.running.value).toBe(false)
    const run = start()
    await vi.waitFor(() => expect(opened).toHaveLength(1))
    expect(stream.running.value).toBe(true)

    opened[0]!.send({ currentStage: 'routes', requestErrors: [{ operation: 'Routes', message: 'timed out' } as any] })
    await vi.waitFor(() => expect(stream.failed.value).toBe(true))
    expect(stream.running.value).toBe(true)

    opened[0]!.send({ currentStage: 'complete' })
    opened[0]!.end()
    expect(await run).toBe(true)
    expect(stream.running.value).toBe(false)
  })

  it('stays on when a newer run replaces one', async () => {
    const first = start()
    await vi.waitFor(() => expect(opened).toHaveLength(1))
    const second = start()
    expect(await first).toBe(false)
    expect(opened[0]!.signal.aborted).toBe(true)
    expect(stream.running.value).toBe(true)
    await vi.waitFor(() => expect(opened).toHaveLength(2))
    stream.cancel()
    expect(stream.running.value).toBe(false)
    expect(await second).toBe(false)
  })

  it('stops with its component, and starts nothing after', async () => {
    const run = start()
    await vi.waitFor(() => expect(opened).toHaveLength(1))
    scope.stop()
    expect(opened[0]!.signal.aborted).toBe(true)
    expect(await run).toBe(false)
    expect(await start()).toBe(false)
    expect(opened).toHaveLength(1)
    expect(stream.running.value).toBe(false)
  })
})
