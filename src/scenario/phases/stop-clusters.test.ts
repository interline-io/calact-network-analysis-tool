import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apiFetch, BasicGraphQLClient, parseBbox } from '~~/src/core'
import type { BufferGeographyIntersection } from '~~/src/tl'
import { ScenarioDataReceiver } from '../scenario'
import { runStopClustersPhase, type StopClusterFetchConfig } from './stop-clusters'

// Against the fixture transitland-server (docker/docker-compose.services.yaml):
// the cluster query's stop names, feeds and positions, as the server answers
// them. Downtown Portland, where TriMet and C-TRAN share stops
// on the transit mall.
describe('runStopClustersPhase (integration)', () => {
  const client = new BasicGraphQLClient(
    (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
    apiFetch(''),
  )

  // The fixture's feed versions, as the fixture build loads them, so a
  // rebuilt fixture does not leave this test behind.
  const fixtureVersions = new Map(readFileSync(join(__dirname, '../../../testdata/gtfs/fvs.txt'), 'utf8')
    .split('\n')
    .map(line => line.trim().split(/\s+/))
    .filter(parts => parts.length === 2)
    .map(([feed, sha1]) => [feed!, sha1!]))

  // Runs the phase into a receiver, as a scenario or a refetch does.
  async function run (receiver: ScenarioDataReceiver, config: Partial<StopClusterFetchConfig> = {}) {
    await runStopClustersPhase({
      feedVersions: ['f-c20-trimet', 'f-c20g-c~tran'].map(feedOnestopId => ({
        feedOnestopId,
        feedVersionSha1: fixtureVersions.get(feedOnestopId)!,
      })),
      bbox: parseBbox('-122.69075,45.51358,-122.66809,45.53306'),
      geoDatasetName: 'tiger2021',
      maxDistanceMeters: 100,
      ...config,
    }, client, progress => receiver.onProgress(progress), { onError: (error) => { throw error } })
    const { stopClusters, clusterBufferGeographies } = receiver.getCurrentData()
    expect(stopClusters?.length).toBeGreaterThan(0)
    return { clusters: stopClusters!, demographics: clusterBufferGeographies! }
  }

  it('names every cluster and centers it on one of its own stops', async () => {
    const { clusters } = await run(new ScenarioDataReceiver({}))
    for (const c of clusters) {
      expect(c.memberStopIds, c.id).toContain(c.anchorStopId)
      expect(c.names[0]?.name, c.id).toBe(c.name)
      // The members' positions came with them: one is the center.
      expect(Math.min(...c.names.map(n => n.meters)), c.id).toBe(0)
    }
    // Where both agencies name the stop alike, the cluster takes that name.
    expect(clusters.map(c => c.name)).toContain('NW Everett & 5th')
  }, 60000)

  it('names each cluster\'s places, and loads its demographics with it or on their own', async () => {
    const demographics = { radius: 402, layer: 'tract', tableDatasetName: 'acsdt5y2021' }
    const area = (geographies?: BufferGeographyIntersection[]) => (geographies ?? []).reduce((sum, g) => sum + g.intersectionArea, 0)
    const receiver = new ScenarioDataReceiver({})
    const first = await run(receiver, { membership: 'distance', demographics })
    for (const cluster of first.clusters) {
      expect(cluster.places?.place?.join()).toContain('Portland')
      expect(cluster.places?.county?.join()).toContain('Multnomah')
      expect(first.demographics.get(cluster.id)?.some(g => Object.keys(g.values).length > 0)).toBe(true)
    }

    // A wider radius keeps the clusters and reloads what is around them.
    const id = first.clusters[0]!.id
    const before = area(first.demographics.get(id))
    receiver.clearClusterDemographics()
    const wider = await run(receiver, { clusters: first.clusters, demographics: { ...demographics, radius: 800 } })
    expect(wider.clusters).toBe(first.clusters)
    expect(wider.demographics.size).toBe(first.clusters.length)
    expect(area(wider.demographics.get(id))).toBeGreaterThan(before)
  }, 60000)
})
