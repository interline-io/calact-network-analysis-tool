/**
 * Naming stop clusters from their stops' GTFS names.
 *
 * A cluster takes one of its stops' names, exactly as the agency published it.
 * The rule never reads into a name or edits it: names are compared only as
 * wholes. The name the most feeds use wins, so one agency's many bays do not
 * outvote the others; then the one whose stops have the most routes; then the
 * one of the stop nearest the cluster's center. Every name goes with the
 * cluster, ranked, so the app can show how its name was chosen.
 */

import { groupBy } from '~~/src/core'

// A cluster's stop, as naming reads it.
export interface NamedStop {
  id: number
  // The name of the stop's parent station where the feed gives it one, else its
  // own.
  name: string
  feedOnestopId: string
  routeIds: number[]
  // From the cluster's center.
  meters: number
}

// One of the names a cluster's stops use.
export interface ClusterNameCandidate {
  name: string
  // Distinct feeds and routes of the stops that use it, and how many there are.
  feeds: number
  routes: number
  stops: number
  // The nearest of those stops to the cluster's center, in whole meters.
  meters: number
}

// The rule in words, for the app to show: keep it to what rankClusterNames does.
export const CLUSTER_NAMING_RULE = 'A cluster takes the name the most feeds use for its stops. Ties go to the name with the most routes, then to the stop nearest the center. A stop in a station goes by the station\'s name.'

// The names the stops use, the cluster's own first.
export function rankClusterNames (stops: NamedStop[]): ClusterNameCandidate[] {
  // In id order, which settles what the rule leaves tied, so a cluster's name
  // never varies.
  const ordered = [...stops].sort((a, b) => a.id - b.id)
  return [...groupBy(ordered, s => s.name)]
    .map(([name, users]) => ({
      name,
      feeds: new Set(users.map(s => s.feedOnestopId)).size,
      routes: new Set(users.flatMap(s => s.routeIds)).size,
      stops: users.length,
      meters: Math.round(Math.min(...users.map(s => s.meters))),
    }))
    .sort((a, b) => b.feeds - a.feeds || b.routes - a.routes || a.meters - b.meters)
}

// Which step of the rule chose the first of the ranked names, in words.
export function explainClusterName (names: ClusterNameCandidate[]): string {
  const [first, second] = names
  if (!first) {
    return 'None of its stops has a name.'
  }
  if (!second) {
    return 'It is the only name its stops use.'
  }
  if (first.feeds > second.feeds) {
    return `The most feeds use it: ${first.feeds}, and no other name has more than ${second.feeds}.`
  }
  const tied = `${first.feeds === 1 ? '1 feed uses' : `${first.feeds} feeds use`} it, the same as "${second.name}"`
  if (first.routes > second.routes) {
    return `${tied}. Its stops have more routes: ${first.routes}, against ${second.routes}.`
  }
  if (first.meters < second.meters) {
    return `${tied}, and their stops have as many routes. It has the stop nearest the center: ${first.meters} m away, against ${second.meters} m.`
  }
  return `${tied}. Their stops have as many routes and are as near the center, so the first by stop ID was used.`
}
