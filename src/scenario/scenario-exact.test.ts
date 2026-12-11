import { describe, it, expect, vi } from 'vitest'
import { apiFetch, BasicGraphQLClient, parseBbox, SCENARIO_DEFAULTS } from '~~/src/core'
import { streamScenario, type ScenarioConfig, type ScenarioProgress } from '~~/src/scenario'

// The frames a run streams to its controller
function capture () {
  const sent: ScenarioProgress[] = []
  const controller = {
    enqueue: (chunk: Uint8Array) => {
      for (const line of new TextDecoder().decode(chunk).split('\n')) {
        if (line.trim()) { sent.push(JSON.parse(line)) }
      }
    },
    close: vi.fn(),
    error: vi.fn(),
  } as unknown as ReadableStreamDefaultController
  return { sent, controller }
}

describe('an exact run (integration)', () => {
  it('ends with its refusal before any phase emits', async () => {
    const client = new BasicGraphQLClient(
      (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
      apiFetch(''),
    )
    // The largest GraphQL Int, which no feed version has
    const missing = 2147483647
    const config: ScenarioConfig = {
      reportName: 'exact-test',
      bbox: parseBbox('-122.69075,45.51358,-122.66809,45.53306'),
      geoDatasetName: SCENARIO_DEFAULTS.geoDatasetName,
      feedVersionOverrides: { 'f-c20-trimet': missing },
      exactFeedVersions: true,
    }
    const { sent, controller } = capture()
    const refusal = await streamScenario(controller, config, client)

    expect(refusal).toMatchObject({ unavailable: [{ onestop_id: 'f-c20-trimet', fv_id: missing, reason: 'not-found' }] })
    // The stream ends with the refusal's reason in place of 'complete'
    expect(sent.map(p => p.currentStage)).toEqual(['ready', 'error'])
    expect(sent.at(-1)?.error).toEqual({ message: refusal?.refusal })
  })
})
