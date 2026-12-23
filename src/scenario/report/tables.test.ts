import { describe, it, expect } from 'vitest'
import type { TableColumn } from '~~/src/core'
import { buildRouteColumns, buildStopColumns, buildStopGeoAggregateColumns } from './tables'

const labels = (cols: TableColumn[]) => cols.map(c => c.label)
const tooltip = (cols: TableColumn[], label: string) => cols.find(c => c.label === label)?.tooltip

describe('route columns (#239)', () => {
  const allDay = buildRouteColumns(true, false)
  const window = buildRouteColumns(false, false)

  it('lists frequencies, trip times and fares, with trips per day or, in a time window, per hour', () => {
    const expected = (trips: string) => [
      'Route ID', 'Route Name', 'Mode', 'Agency',
      trips,
      'Average Frequency', 'Fastest Frequency', 'Slowest Frequency',
      'Earliest Trip Start', 'Earliest Trip End',
      'Latest Trip Start', 'Latest Trip End',
      'Fare Category', 'Min Fare', 'Max Fare', 'Fare Source', 'Fare Notes',
    ]
    expect(labels(allDay)).toEqual(expected('Average Trips per Day'))
    expect(labels(window)).toEqual(expected('Average Trips per Hour'))
  })

  it('says averages count calendar days, not service days', () => {
    expect(tooltip(allDay, 'Average Trips per Day')).toContain('calendar days')
    expect(tooltip(window, 'Average Trips per Hour')).toContain('calendar days')
    expect(tooltip(window, 'Average Trips per Hour')).not.toContain('service days')
  })

  it('says frequencies are between consecutive trips, within the time window if there is one', () => {
    for (const label of ['Average Frequency', 'Fastest Frequency', 'Slowest Frequency']) {
      expect(tooltip(allDay, label), label).toContain('consecutive trips')
      expect(tooltip(allDay, label), label).not.toContain('days and times')
      expect(tooltip(window, label), label).toContain('consecutive trips')
      expect(tooltip(window, label), label).toContain('days and times')
    }
    expect(tooltip(allDay, 'Slowest Frequency')).toContain('excepting gaps between trips on different service days')
  })
})

describe('stop columns (#239)', () => {
  it('counts total visits, with no average', () => {
    const cols = buildStopColumns(true, false)
    expect(labels(cols)).toEqual([
      'Stop ID', 'Stop Name', 'Modes',
      'Routes Served', 'Agencies Served',
      'Total Visits During Time Period',
    ])
    expect(tooltip(cols, 'Total Visits During Time Period')).toMatch(/^The sum of all visits .* across all calendar days included/)
    expect(tooltip(buildStopColumns(false, false), 'Total Visits During Time Period')).toContain('calendar days and hours')
  })

  it('counts the same for an area\'s stops', () => {
    expect(labels(buildStopGeoAggregateColumns(true, false)).slice(0, 6)).toEqual([
      'Name', 'Number of Stops', 'Modes', 'Routes Served', 'Agencies Served', 'Total Visits During Time Period',
    ])
  })
})
