import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apiFetch, BasicGraphQLClient, parseBbox } from '~~/src/core'
import { runStopClustersPhase } from './stop-clusters'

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

  it('names every cluster and centers it on one of its own stops', async () => {
    const clusters = await runStopClustersPhase({
      feedVersions: ['f-c20-trimet', 'f-c20g-c~tran'].map(feedOnestopId => ({
        feedOnestopId,
        feedVersionSha1: fixtureVersions.get(feedOnestopId)!,
      })),
      bbox: parseBbox('-122.69075,45.51358,-122.66809,45.53306'),
      geoDatasetName: 'tiger2021',
      maxDistanceMeters: 100,
    }, client, async () => {})
    expect(clusters.length).toBeGreaterThan(0)
    for (const c of clusters) {
      expect(c.memberStopIds, c.id).toContain(c.anchorStopId)
      expect(c.names[0]?.name, c.id).toBe(c.name)
      // The members' positions came with them: one is the center.
      expect(Math.min(...c.names.map(n => n.meters)), c.id).toBe(0)
    }
    // Where both agencies name the stop alike, the cluster takes that name.
    expect(clusters.map(c => c.name)).toContain('NW Everett & 5th')
  })
})
