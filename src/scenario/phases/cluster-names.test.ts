import { describe, expect, it } from 'vitest'
import { explainClusterName, rankClusterNames, type NamedStop } from './cluster-names'

// Each stop as its name, feed, routes and meters from the center.
function rank (...rows: [name: string, feed: string, routes: number[], meters: number][]) {
  const stops = rows.map(([name, feedOnestopId, routeIds, meters], i): NamedStop => ({ id: i + 1, name, feedOnestopId, routeIds, meters }))
  const names = rankClusterNames(stops)
  return { names: names.map(n => n.name), first: names[0], why: explainClusterName(names) }
}

describe('rankClusterNames', () => {
  it('takes the only name there is', () => {
    const { names, why } = rank(['NW Everett & 5th', 'trimet', [1], 0], ['NW Everett & 5th', 'ctran', [2], 5])
    expect(names).toEqual(['NW Everett & 5th'])
    expect(why).toBe('It is the only name its stops use.')
  })

  it('takes the name the most feeds use, not the most stops or routes', () => {
    const { names, why } = rank(
      ['Bay A', 'trimet', [1, 2, 3], 0],
      ['Bay A', 'trimet', [4, 5], 0],
      ['Union Station', 'amtrak', [6], 40],
      ['Union Station', 'point', [7], 50],
    )
    expect(names).toEqual(['Union Station', 'Bay A'])
    expect(why).toBe('The most feeds use it: 2, and no other name has more than 1.')
  })

  it('then the most routes, counting a route once', () => {
    const { names, first, why } = rank(
      ['Bend Hawthorne Station', 'breeze', [1, 2], 0],
      ['Hawthorne Station', 'cet', [3, 4], 30],
      ['Hawthorne Station', 'cet', [4, 5], 20],
    )
    expect(names[0]).toBe('Hawthorne Station')
    expect(first).toEqual({ name: 'Hawthorne Station', feeds: 1, routes: 3, stops: 2, meters: 20 })
    expect(why).toBe('1 feed uses it, the same as "Bend Hawthorne Station". Its stops have more routes: 3, against 2.')
  })

  it('then the stop nearest the center', () => {
    const { names, why } = rank(['Main & 3rd', 'a', [1], 12.4], ['3rd at Main', 'b', [2], 0])
    expect(names[0]).toBe('3rd at Main')
    expect(why).toContain('nearest the center: 0 m away, against 12 m')
  })

  it('then the lowest stop id, whatever order the stops come in', () => {
    const stops: NamedStop[] = [
      { id: 9, name: 'East side', feedOnestopId: 'a', routeIds: [1], meters: 5 },
      { id: 4, name: 'West side', feedOnestopId: 'b', routeIds: [2], meters: 5 },
    ]
    expect(rankClusterNames(stops)[0]?.name).toBe('West side')
    expect(rankClusterNames([...stops].reverse())[0]?.name).toBe('West side')
    expect(explainClusterName(rankClusterNames(stops))).toContain('the first by stop ID was used')
  })

  it('tells apart names that differ at all, and gives none for no stops', () => {
    expect(rank(['Main St', 'a', [1], 0], ['Main St.', 'b', [2], 5]).names).toHaveLength(2)
    expect(rank().why).toBe('None of its stops has a name.')
  })
})
