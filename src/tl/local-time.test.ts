import { describe, expect, it } from 'vitest'
import { calendarDate, calendarTime, localTime, windowMidnight } from './local-time'

const HOUR = 3600
// 2026-10-31 is a Saturday, and clocks go back the night after.
const FRI = '2026-10-30'
const SAT = '2026-10-31'

describe('localTime', () => {
  it('runs on past midnight into the next date', () => {
    expect(localTime(FRI, 25 * HOUR)).toBe(localTime(SAT, HOUR))
    expect(calendarTime(localTime(FRI, 25 * HOUR))).toEqual({ date: SAT, seconds: HOUR })
  })
})

describe('calendarDate', () => {
  it('moves a time past midnight to the date it falls on, across months and years', () => {
    expect(calendarDate(FRI, 86399)).toBe(FRI)
    expect(calendarDate(FRI, 86400)).toBe(SAT)
    expect(calendarDate(SAT, 25 * HOUR)).toBe('2026-11-01')
    expect(calendarDate('2026-12-31', 49 * HOUR)).toBe('2027-01-02')
  })
})

describe('windowMidnight', () => {
  const midnightOf = (serviceDate: string, hours: number, start: number, end: number) => {
    const midnight = windowMidnight(localTime(serviceDate, hours * HOUR), { startTime: start * HOUR, endTime: end * HOUR })
    return midnight === undefined ? undefined : calendarTime(midnight).date
  }

  it('gives the calendar date whose window holds the time', () => {
    expect(midnightOf(FRI, 8, 6, 10)).toBe(FRI)
    expect(midnightOf(FRI, 11, 6, 10)).toBeUndefined()
    expect(midnightOf(FRI, 24.5, 0, 1)).toBe(SAT)
  })

  it('takes the start of a date as the night before\'s, in a window past midnight', () => {
    expect(midnightOf(FRI, 24.5, 23, 25)).toBe(FRI)
    expect(midnightOf(SAT, 0.5, 23, 25)).toBe(FRI)
    expect(midnightOf(SAT, 23.5, 23, 25)).toBe(SAT)
  })

  it('puts midnight in one date\'s window only', () => {
    expect(midnightOf(FRI, 24, 0, 24)).toBe(SAT)
    expect(midnightOf(FRI, 24, 23, 24)).toBe(FRI)
  })
})
