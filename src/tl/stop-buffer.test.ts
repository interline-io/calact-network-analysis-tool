import { describe, it, expect } from 'vitest'
import { gql } from 'graphql-tag'
import { apiFetch, BasicGraphQLClient, polygonBbox, type PolygonalGeometry } from '~~/src/core'
import { routeStopBufferQuery, type RouteStopBufferResponse } from './stop-buffer'

// The stop buffer overlay's one query, against the fixture tlserver, so a
// field the server renames or answers differently fails here. Needs the
// fixture services: `./docker/reset-test-services.sh`.
describe('routeStopBufferQuery (integration)', () => {
  const client = new BasicGraphQLClient(
    (process.env.TRANSITLAND_API_BASE || 'http://localhost:28080') + '/query',
    apiFetch(''),
  )

  const routeIdsQuery = gql`
    query ($limit: Int!) {
      routes(
        limit: $limit,
        where: {bbox: {min_lon: -122.69, min_lat: 45.513, max_lon: -122.668, max_lat: 45.533}}
      ) { id }
    }
  `

  // The north-south extent of each route's buffer, in degrees
  async function bufferHeights (ids: number[], radius: number): Promise<number[]> {
    const { data } = await client.query<{ routes: RouteStopBufferResponse[] }>(routeStopBufferQuery, { ids, radius, limit: ids.length })
    const byId = new Map(data?.routes.map(r => [r.id, r.route_stop_buffer?.stop_buffer]))
    return ids.map((id) => {
      const box = polygonBbox(byId.get(id) as PolygonalGeometry | undefined)
      expect(box, `route ${id} has a buffer`).toBeDefined()
      return box!.ne.lat - box!.sw.lat
    })
  }

  it('returns an area for each route, which reaches further with the radius', async () => {
    const { data } = await client.query<{ routes: { id: number }[] }>(routeIdsQuery, { limit: 3 })
    const ids = data?.routes.map(r => r.id) ?? []
    expect(ids).toHaveLength(3)
    const near = await bufferHeights(ids, 100)
    const far = await bufferHeights(ids, 400)
    // 300 m further both ways, at about 111 km per degree of latitude
    far.forEach((height, i) => expect(height - near[i]!).toBeCloseTo(600 / 111000, 3))
  })
})
