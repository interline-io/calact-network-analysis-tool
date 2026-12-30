import { gql } from 'graphql-tag'

// Stop clustering: the only server-side step is the proximity test.
// `nearby_stops(radius)` resolves to a PostGIS ST_DWithin search, so "which
// stops are within X meters of which" is answered by the backend — the client
// never does geometry. Each scenario stop is returned with its agencies/routes
// (for the cross-agency rule) and its in-radius neighbor ids (the cluster edges).

export const stopClusterQuery = gql`
query StopClusters($limit: Int, $after: Int, $where: StopFilter, $radius: Float, $nearbyLimit: Int) {
  stops(limit: $limit, after: $after, where: $where) {
    id
    # For naming the cluster after what its members' feeds call the place.
    # (Each page is one feed version, so the feed comes from the request.)
    stop_name
    parent {
      stop_name
    }
    geometry
    # Without an explicit limit the backend returns 100; 1000 is its maximum.
    route_stops(limit: 1000) {
      route_id
      agency_id
    }
    nearby_stops(radius: $radius, limit: $nearbyLimit) {
      id
    }
  }
}`

// Raw GraphQL shape for one stop in the cluster query response.
export interface StopClusterStopResponse {
  id: number
  stop_name?: string | null
  parent?: { stop_name?: string | null } | null
  geometry?: GeoJSON.Point | null
  route_stops: {
    route_id: number
    agency_id: number
  }[]
  nearby_stops: {
    id: number
  }[]
}
