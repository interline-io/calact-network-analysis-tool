import { describe, expect, it } from 'vitest'
import { calendarDate, calendarTime, localTime } from './local-time'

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
