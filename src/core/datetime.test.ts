import { afterEach, describe, it, expect, vi } from 'vitest'
import {
  normalizeDate,
  normalizeTime,
  parseDate,
  fmtDate,
  fmtDateRange,
  parseTime,
  fmtTime,
  asDate,
  asTime,
  asDateString,
  asTimeString,
  defaultEndDate,
  defaultStartDate,
  getLocalDateNoTime,
  getUTCDateNoTime,
  parseHMS,
  serviceDayStart,
  dateToSeconds,
  timeWindowSeconds,
  parseTimeWindow,
  inTimeWindow,
  windowMidnight,
  formatServiceDate,
  formatGtfsTime,
  formatGtfsTimeFull,
  formatDuration,
  validEndDate,
  FEED_ARCHIVE_MIN_DATE,
  WIDE_DATE_YEARS_FORWARD,
  wideMaxAllowedDate,
  wideMinAllowedDate
} from './datetime'

describe('normalizeDate', () => {
  it('strips time components from a valid date', () => {
    const d = new Date(2024, 6, 15, 14, 30, 45, 123)
    const result = normalizeDate(d)!
    expect(result.getFullYear()).toBe(2024)
    expect(result.getMonth()).toBe(6)
    expect(result.getDate()).toBe(15)
    expect(result.getHours()).toBe(0)
    expect(result.getMinutes()).toBe(0)
    expect(result.getSeconds()).toBe(0)
    expect(result.getMilliseconds()).toBe(0)
  })

  it('returns undefined for undefined input', () => {
    expect(normalizeDate(undefined)).toBeUndefined()
  })

  it('returns undefined for an invalid date', () => {
    expect(normalizeDate(new Date('not-a-date'))).toBeUndefined()
  })
})

describe('normalizeTime', () => {
  it('normalizes date component to 2020-01-01 and keeps time', () => {
    const d = new Date(2024, 6, 15, 14, 30, 45, 123)
    const result = normalizeTime(d)!
    expect(result.getFullYear()).toBe(2020)
    expect(result.getMonth()).toBe(0) // January
    expect(result.getHours()).toBe(14)
    expect(result.getMinutes()).toBe(30)
    expect(result.getSeconds()).toBe(45)
    expect(result.getMilliseconds()).toBe(0)
  })

  it('returns undefined for undefined input', () => {
    expect(normalizeTime(undefined)).toBeUndefined()
  })

  it('returns undefined for an invalid date', () => {
    expect(normalizeTime(new Date('invalid'))).toBeUndefined()
  })
})

describe('parseDate', () => {
  it('parses a valid yyyy-MM-dd string', () => {
    const result = parseDate('2024-07-15')!
    expect(result.getFullYear()).toBe(2024)
    expect(result.getMonth()).toBe(6) // July = 6 (0-indexed)
    expect(result.getDate()).toBe(15)
    expect(result.getHours()).toBe(0)
  })

  it('returns undefined for undefined input', () => {
    expect(parseDate(undefined)).toBeUndefined()
  })

  it('returns undefined for empty string', () => {
    expect(parseDate('')).toBeUndefined()
  })

  it('returns undefined for an invalid date string', () => {
    expect(parseDate('not-a-date')).toBeUndefined()
  })

  it('parses boundary dates', () => {
    const jan1 = parseDate('2020-01-01')!
    expect(jan1.getFullYear()).toBe(2020)
    expect(jan1.getMonth()).toBe(0)
    expect(jan1.getDate()).toBe(1)

    const dec31 = parseDate('2024-12-31')!
    expect(dec31.getFullYear()).toBe(2024)
    expect(dec31.getMonth()).toBe(11)
    expect(dec31.getDate()).toBe(31)
  })

  // Out-of-range dates: date-fns parse rejects these (unlike JS Date constructor)
  it('returns undefined for January 32', () => {
    expect(parseDate('2024-01-32')).toBeUndefined()
  })

  it('returns undefined for January 0', () => {
    expect(parseDate('2024-01-00')).toBeUndefined()
  })

  it('returns undefined for February 30', () => {
    expect(parseDate('2024-02-30')).toBeUndefined()
  })

  it('returns undefined for February 29 in non-leap year', () => {
    expect(parseDate('2023-02-29')).toBeUndefined()
  })

  it('parses February 29 in leap year', () => {
    const result = parseDate('2024-02-29')!
    expect(result).toBeDefined()
    expect(result.getMonth()).toBe(1)
    expect(result.getDate()).toBe(29)
  })

  it('returns undefined for month 13', () => {
    expect(parseDate('2024-13-01')).toBeUndefined()
  })

  it('returns undefined for month 00', () => {
    expect(parseDate('2024-00-01')).toBeUndefined()
  })

  it('returns undefined for negative day', () => {
    expect(parseDate('2024-01--1')).toBeUndefined()
  })
})

describe('fmtDate', () => {
  it('formats a valid date with default format', () => {
    const d = new Date(2024, 6, 15)
    expect(fmtDate(d)).toBe('2024-07-15')
  })

  it('formats a valid date with custom format', () => {
    const d = new Date(2024, 6, 15)
    expect(fmtDate(d, 'MM/dd/yyyy')).toBe('07/15/2024')
  })

  it('formats with P (locale short date)', () => {
    const d = new Date(2024, 6, 15)
    // 'P' produces locale-dependent output, just check it's non-empty
    expect(fmtDate(d, 'P')).toBeTruthy()
  })

  it('returns empty string for undefined', () => {
    expect(fmtDate(undefined)).toBe('')
  })

  it('returns empty string for invalid date', () => {
    expect(fmtDate(new Date('invalid'))).toBe('')
  })

  it('returns empty string for NaN date', () => {
    expect(fmtDate(new Date(NaN))).toBe('')
  })

  it('handles ISO string input from JSON deserialization', () => {
    // When Date objects are serialized to JSON and parsed back, they become strings.
    // fmtDate should handle this gracefully on the server side.
    // Using T08:00:00.000Z (not T00:00:00.000Z) so that even in negative-offset
    // timezones (e.g. US Pacific, UTC-8) the local date is still March 2.
    const isoString = '2026-03-02T08:00:00.000Z'
    expect(fmtDate(isoString)).toBe('2026-03-02')
  })

  it('returns a non-empty string for date-only string input', () => {
    // A plain 'yyyy-MM-dd' string parsed via new Date() becomes UTC midnight,
    // which may display as the previous day in negative-offset timezones.
    // The important thing is that fmtDate doesn't return '' for valid date strings.
    const dateString = '2026-03-02'
    expect(fmtDate(dateString)).not.toBe('')
  })
})

describe('fmtDateRange', () => {
  it('names a range, or one day', () => {
    expect(fmtDateRange('2026-12-07', '2026-12-13')).toBe('2026-12-07 to 2026-12-13')
    expect(fmtDateRange(new Date(2026, 11, 7), new Date(2026, 11, 7))).toBe('2026-12-07')
    expect(fmtDateRange(undefined, '2026-12-13')).toBe('2026-12-13')
  })
})

describe('parseTime', () => {
  it('parses a valid HH:mm:ss string', () => {
    const result = parseTime('14:30:45')!
    expect(result.getHours()).toBe(14)
    expect(result.getMinutes()).toBe(30)
    expect(result.getSeconds()).toBe(45)
    // Date component should be normalized to 2020-01-01
    expect(result.getFullYear()).toBe(2020)
    expect(result.getMonth()).toBe(0)
  })

  it('parses midnight', () => {
    const result = parseTime('00:00:00')!
    expect(result.getHours()).toBe(0)
    expect(result.getMinutes()).toBe(0)
    expect(result.getSeconds()).toBe(0)
  })

  it('parses end of day', () => {
    const result = parseTime('23:59:59')!
    expect(result.getHours()).toBe(23)
    expect(result.getMinutes()).toBe(59)
    expect(result.getSeconds()).toBe(59)
  })

  it('returns undefined for undefined input', () => {
    expect(parseTime(undefined)).toBeUndefined()
  })

  it('returns undefined for empty string', () => {
    expect(parseTime('')).toBeUndefined()
  })

  it('returns undefined for invalid time string', () => {
    expect(parseTime('not-a-time')).toBeUndefined()
  })

  // Out-of-range times: date-fns parse rejects these
  it('returns undefined for hour 25', () => {
    expect(parseTime('25:00:00')).toBeUndefined()
  })

  it('returns undefined for hour 24', () => {
    expect(parseTime('24:00:00')).toBeUndefined()
  })

  it('returns undefined for minute 60', () => {
    expect(parseTime('12:60:00')).toBeUndefined()
  })

  it('returns undefined for second 60', () => {
    expect(parseTime('12:00:60')).toBeUndefined()
  })

  it('returns undefined for negative hour', () => {
    expect(parseTime('-1:00:00')).toBeUndefined()
  })

  it('returns undefined for partial time (HH:mm only)', () => {
    expect(parseTime('12:30')).toBeUndefined()
  })
})

describe('fmtTime', () => {
  it('formats a valid time with default format', () => {
    const d = new Date(2020, 0, 1, 14, 30, 45)
    expect(fmtTime(d)).toBe('14:30:45')
  })

  it('formats a valid time with custom format', () => {
    const d = new Date(2020, 0, 1, 14, 30, 45)
    expect(fmtTime(d, 'h:mm a')).toBe('2:30 PM')
  })

  it('formats with p (locale short time)', () => {
    const d = new Date(2020, 0, 1, 14, 30, 0)
    expect(fmtTime(d, 'p')).toBeTruthy()
  })

  it('returns empty string for undefined', () => {
    expect(fmtTime(undefined)).toBe('')
  })

  it('returns empty string for invalid date', () => {
    expect(fmtTime(new Date('invalid'))).toBe('')
  })

  it('returns empty string for NaN date', () => {
    expect(fmtTime(new Date(NaN))).toBe('')
  })

  it('handles ISO string input from JSON deserialization', () => {
    // When Date objects are serialized to JSON and parsed back, they become strings.
    // fmtTime should handle this gracefully on the server side.
    const isoString = '2026-03-02T14:30:45.000Z'
    const result = fmtTime(isoString)
    expect(result).not.toBe('')
  })

  it('returns empty string for invalid string input', () => {
    expect(fmtTime('not-a-time')).toBe('')
  })
})

describe('asDate', () => {
  it('converts a valid date string to a Date', () => {
    const result = asDate('2024-07-15')!
    expect(result.getFullYear()).toBe(2024)
    expect(result.getMonth()).toBe(6)
    expect(result.getDate()).toBe(15)
  })

  it('converts a Date object by normalizing it', () => {
    const input = new Date(2024, 6, 15, 10, 30, 0)
    const result = asDate(input)!
    expect(result.getFullYear()).toBe(2024)
    expect(result.getHours()).toBe(0) // time stripped
  })

  it('returns undefined for invalid string', () => {
    expect(asDate('garbage')).toBeUndefined()
  })

  it('returns undefined for undefined (cast as Date)', () => {
    expect(asDate(undefined)).toBeUndefined()
  })

  it('returns undefined for null (cast as Date)', () => {
    expect(asDate(null)).toBeUndefined()
  })

  it('returns undefined for a number', () => {
    expect(asDate(1234567890000)).toBeUndefined()
  })

  it('returns undefined for a boolean', () => {
    expect(asDate(true)).toBeUndefined()
  })
})

describe('asTime', () => {
  it('converts a valid time string to a Date', () => {
    const result = asTime('09:15:30')!
    expect(result.getHours()).toBe(9)
    expect(result.getMinutes()).toBe(15)
    expect(result.getSeconds()).toBe(30)
  })

  it('converts a Date object by normalizing it as a time', () => {
    const input = new Date(2024, 6, 15, 9, 15, 30)
    const result = asTime(input)!
    expect(result.getFullYear()).toBe(2020)
    expect(result.getHours()).toBe(9)
    expect(result.getMinutes()).toBe(15)
  })

  it('returns undefined for invalid string', () => {
    expect(asTime('nope')).toBeUndefined()
  })

  it('returns undefined for undefined', () => {
    expect(asTime(undefined)).toBeUndefined()
  })

  it('returns undefined for a number', () => {
    expect(asTime(1234567890000)).toBeUndefined()
  })

  it('returns undefined for null', () => {
    expect(asTime(null)).toBeUndefined()
  })
})

describe('asDateString', () => {
  it('converts a valid date string to canonical format', () => {
    expect(asDateString('2024-07-15')).toBe('2024-07-15')
  })

  it('converts a Date object to a date string', () => {
    const d = new Date(2024, 6, 15, 10, 30)
    expect(asDateString(d)).toBe('2024-07-15')
  })

  it('returns undefined for invalid input', () => {
    expect(asDateString('garbage')).toBeUndefined()
  })

  it('returns undefined for undefined', () => {
    expect(asDateString(undefined)).toBeUndefined()
  })

  it('returns undefined for null', () => {
    expect(asDateString(null)).toBeUndefined()
  })
})

describe('asTimeString', () => {
  it('converts a valid time string to canonical format', () => {
    expect(asTimeString('09:15:30')).toBe('09:15:30')
  })

  it('converts a Date object to a time string', () => {
    const d = new Date(2024, 6, 15, 9, 15, 30)
    expect(asTimeString(d)).toBe('09:15:30')
  })

  it('returns undefined for invalid input', () => {
    expect(asTimeString('garbage')).toBeUndefined()
  })

  it('returns undefined for undefined', () => {
    expect(asTimeString(undefined)).toBeUndefined()
  })
})

describe('getLocalDateNoTime', () => {
  it('returns today at midnight local time', () => {
    const now = new Date()
    const result = getLocalDateNoTime()
    expect(result.getFullYear()).toBe(now.getFullYear())
    expect(result.getMonth()).toBe(now.getMonth())
    expect(result.getDate()).toBe(now.getDate())
    expect(result.getHours()).toBe(0)
    expect(result.getMinutes()).toBe(0)
    expect(result.getSeconds()).toBe(0)
    expect(result.getMilliseconds()).toBe(0)
  })
})

describe('getUTCDateNoTime', () => {
  it('returns today at midnight UTC', () => {
    const now = new Date()
    const result = getUTCDateNoTime()
    expect(result.getUTCFullYear()).toBe(now.getUTCFullYear())
    expect(result.getUTCMonth()).toBe(now.getUTCMonth())
    expect(result.getUTCDate()).toBe(now.getUTCDate())
    // Time components should be 0 (constructed via local Date constructor with UTC values)
    expect(result.getHours()).toBe(0)
    expect(result.getMinutes()).toBe(0)
    expect(result.getSeconds()).toBe(0)
  })
})

describe('parseHMS', () => {
  it('parses a valid HH:mm:ss to seconds', () => {
    expect(parseHMS('01:00:00')).toBe(3600)
    expect(parseHMS('00:01:00')).toBe(60)
    expect(parseHMS('00:00:01')).toBe(1)
    expect(parseHMS('12:30:45')).toBe(12 * 3600 + 30 * 60 + 45)
  })

  it('parses midnight as 0', () => {
    expect(parseHMS('00:00:00')).toBe(0)
  })

  it('parses 23:59:59', () => {
    expect(parseHMS('23:59:59')).toBe(23 * 3600 + 59 * 60 + 59)
  })

  it('handles GTFS times beyond 24 hours', () => {
    // GTFS allows times like 25:00:00 for services past midnight
    expect(parseHMS('25:00:00')).toBe(25 * 3600)
  })

  it('returns -1 for undefined', () => {
    expect(parseHMS(undefined)).toBe(-1)
  })

  it('returns -1 for empty string', () => {
    expect(parseHMS('')).toBe(-1)
  })

  it('returns -1 for invalid format (too few parts)', () => {
    expect(parseHMS('12:30')).toBe(-1)
  })

  it('returns -1 for non-numeric parts', () => {
    expect(parseHMS('ab:cd:ef')).toBe(-1)
  })

  it('returns -1 for completely invalid string', () => {
    expect(parseHMS('not-a-time')).toBe(-1)
  })
})

describe('dateToSeconds', () => {
  it('converts a Date to seconds since midnight', () => {
    const d = new Date(2024, 6, 15, 14, 30, 45)
    expect(dateToSeconds(d)).toBe(14 * 3600 + 30 * 60 + 45)
  })

  it('returns 0 for midnight', () => {
    const d = new Date(2024, 6, 15, 0, 0, 0)
    expect(dateToSeconds(d)).toBe(0)
  })

  it('returns correct value for end of day', () => {
    const d = new Date(2024, 6, 15, 23, 59, 59)
    expect(dateToSeconds(d)).toBe(23 * 3600 + 59 * 60 + 59)
  })

  it('returns undefined for undefined', () => {
    expect(dateToSeconds(undefined)).toBeUndefined()
  })
})

describe('formatGtfsTime', () => {
  it('renders seconds-since-midnight as HH:MM', () => {
    expect(formatGtfsTime(0)).toBe('00:00')
    expect(formatGtfsTime(9 * 3600)).toBe('09:00')
    expect(formatGtfsTime(9 * 3600 + 30 * 60)).toBe('09:30')
    expect(formatGtfsTime(23 * 3600 + 59 * 60)).toBe('23:59')
  })

  it('does NOT wrap at 24h (preserves GTFS after-midnight service day semantics)', () => {
    expect(formatGtfsTime(25 * 3600 + 30 * 60)).toBe('25:30')
    expect(formatGtfsTime(26 * 3600)).toBe('26:00')
  })

  it('drops the sub-minute component', () => {
    expect(formatGtfsTime(9 * 3600 + 45)).toBe('09:00')
  })

  it('returns empty string for invalid input', () => {
    expect(formatGtfsTime(undefined)).toBe('')
    expect(formatGtfsTime(null)).toBe('')
    expect(formatGtfsTime('09:00')).toBe('')
    expect(formatGtfsTime(-1)).toBe('')
    expect(formatGtfsTime(NaN)).toBe('')
    expect(formatGtfsTime(Infinity)).toBe('')
  })
})

describe('formatGtfsTimeFull', () => {
  it('renders seconds-since-midnight as HH:MM:SS', () => {
    expect(formatGtfsTimeFull(0)).toBe('00:00:00')
    expect(formatGtfsTimeFull(9 * 3600)).toBe('09:00:00')
    expect(formatGtfsTimeFull(9 * 3600 + 30 * 60)).toBe('09:30:00')
    expect(formatGtfsTimeFull(9 * 3600 + 30 * 60 + 45)).toBe('09:30:45')
    expect(formatGtfsTimeFull(23 * 3600 + 59 * 60 + 59)).toBe('23:59:59')
  })

  it('does NOT wrap at 24h (preserves GTFS after-midnight service day semantics)', () => {
    expect(formatGtfsTimeFull(25 * 3600 + 30 * 60)).toBe('25:30:00')
    expect(formatGtfsTimeFull(26 * 3600)).toBe('26:00:00')
  })

  it('returns empty string for invalid input', () => {
    expect(formatGtfsTimeFull(undefined)).toBe('')
    expect(formatGtfsTimeFull(null)).toBe('')
    expect(formatGtfsTimeFull('09:00:00')).toBe('')
    expect(formatGtfsTimeFull(-1)).toBe('')
    expect(formatGtfsTimeFull(NaN)).toBe('')
    expect(formatGtfsTimeFull(Infinity)).toBe('')
  })
})

describe('formatDuration', () => {
  it('renders durations under an hour with m/s units, dropping zero parts', () => {
    expect(formatDuration(0)).toBe('0s')
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(15 * 60)).toBe('15m')
    expect(formatDuration(9 * 60 + 30)).toBe('9m 30s')
    expect(formatDuration(59 * 60 + 59)).toBe('59m 59s')
  })

  it('renders durations ≥ 1 hour with h/m/s units, dropping zero parts', () => {
    expect(formatDuration(3600)).toBe('1h')
    expect(formatDuration(2 * 3600 + 30 * 60)).toBe('2h 30m')
    expect(formatDuration(2 * 3600 + 45 * 60)).toBe('2h 45m')
    expect(formatDuration(10 * 3600 + 5 * 60 + 7)).toBe('10h 5m 7s')
    // A zero minutes component between non-zero h and s is dropped.
    expect(formatDuration(3600 + 49)).toBe('1h 49s')
  })

  it('rounds fractional seconds to the nearest integer', () => {
    expect(formatDuration(59.4)).toBe('59s')
    expect(formatDuration(59.6)).toBe('1m')
  })

  it('returns empty string for invalid input', () => {
    expect(formatDuration(undefined)).toBe('')
    expect(formatDuration(null)).toBe('')
    expect(formatDuration('15:00')).toBe('')
    expect(formatDuration(-1)).toBe('')
    expect(formatDuration(NaN)).toBe('')
    expect(formatDuration(Infinity)).toBe('')
  })
})

describe('roundtrip consistency', () => {
  it('parseDate -> fmtDate roundtrips correctly', () => {
    const original = '2024-07-15'
    const parsed = parseDate(original)
    expect(fmtDate(parsed)).toBe(original)
  })

  it('parseTime -> fmtTime roundtrips correctly', () => {
    const original = '14:30:45'
    const parsed = parseTime(original)
    expect(fmtTime(parsed)).toBe(original)
  })

  it('asDateString roundtrips a date string', () => {
    expect(asDateString('2024-12-25')).toBe('2024-12-25')
  })

  it('asTimeString roundtrips a time string', () => {
    expect(asTimeString('08:00:00')).toBe('08:00:00')
  })
})

describe('defaultStartDate', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the next Monday with no time component', () => {
    vi.useFakeTimers()
    // 2024-07-17 was a Wednesday; next Monday is 2024-07-22.
    vi.setSystemTime(new Date(2024, 6, 17, 15, 30))
    const d = defaultStartDate()
    expect(d.getDay()).toBe(1)
    expect(asDateString(d)).toBe('2024-07-22')
    expect(d.getHours()).toBe(0)
  })

  it('returns today when today is a Monday', () => {
    vi.useFakeTimers()
    // 2024-07-15 was a Monday.
    vi.setSystemTime(new Date(2024, 6, 15, 9, 0))
    expect(asDateString(defaultStartDate())).toBe('2024-07-15')
  })
})

describe('defaultEndDate', () => {
  it('returns six days after the start (a one-week window)', () => {
    const start = new Date(2024, 6, 15)
    expect(asDateString(defaultEndDate(start))).toBe('2024-07-21')
  })
})

describe('validEndDate', () => {
  const start = new Date(2024, 6, 15)

  it('is always valid in single-day mode', () => {
    expect(validEndDate(start, new Date(2024, 6, 1), true)).toBe(true)
    expect(validEndDate(start, undefined, true)).toBe(true)
  })

  it('accepts an end on or after the start', () => {
    expect(validEndDate(start, new Date(2024, 6, 15), false)).toBe(true)
    expect(validEndDate(start, new Date(2024, 6, 22), false)).toBe(true)
  })

  it('rejects an end before the start', () => {
    expect(validEndDate(start, new Date(2024, 6, 14), false)).toBe(false)
  })

  it('compares date portions only', () => {
    // Same calendar day, later wall-clock time on the start.
    expect(validEndDate(new Date(2024, 6, 15, 23, 59), new Date(2024, 6, 15, 0, 0), false)).toBe(true)
  })

  it('rejects missing dates outside single-day mode', () => {
    expect(validEndDate(undefined, new Date(2024, 6, 15), false)).toBe(false)
    expect(validEndDate(start, undefined, false)).toBe(false)
  })
})

describe('wide date bounds', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('floor is the fixed Feed Archive start date', () => {
    expect(asDateString(wideMinAllowedDate())).toBe(FEED_ARCHIVE_MIN_DATE)
  })

  it('ceiling is WIDE_DATE_YEARS_FORWARD years from today', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 5, 6, 12, 0))
    expect(asDateString(wideMaxAllowedDate())).toBe(`${2026 + WIDE_DATE_YEARS_FORWARD}-06-06`)
  })
})

describe('timeWindowSeconds', () => {
  it('gives seconds since midnight for each bound', () => {
    expect(timeWindowSeconds(new Date(2026, 9, 19, 7, 30), new Date(2026, 9, 19, 9, 0, 15))).toEqual({ startTime: 27000, endTime: 32415 })
  })

  it('covers all day where a bound is not set', () => {
    expect(timeWindowSeconds(undefined, undefined)).toEqual({ startTime: 0, endTime: 86400 })
  })

  it('ends on the next day when the end is no later than the start', () => {
    const at = (h: number) => new Date(2026, 9, 19, h)
    expect(timeWindowSeconds(at(23), at(1))).toEqual({ startTime: 82800, endTime: 90000 })
    expect(timeWindowSeconds(at(23), at(0))).toEqual({ startTime: 82800, endTime: 86400 })
    expect(timeWindowSeconds(at(0), at(0))).toEqual({ startTime: 0, endTime: 86400 })
  })
})

describe('windowMidnight', () => {
  // The day, counted from 0, whose window holds a time given in hours.
  const dayOf = (hours: number, startTime: number, endTime: number) => {
    const midnight = windowMidnight(hours * 3600, { startTime: startTime * 3600, endTime: endTime * 3600 })
    return midnight === undefined ? undefined : midnight / 86400
  }

  it('gives the day whose window holds the time', () => {
    expect(dayOf(8, 6, 10)).toBe(0)
    expect(dayOf(11, 6, 10)).toBeUndefined()
    expect(dayOf(24.5, 0, 1)).toBe(1)
  })

  it('takes the start of a day as the night before\'s, in a window past midnight', () => {
    expect(dayOf(23.5, 23, 25)).toBe(0)
    expect(dayOf(24.5, 23, 25)).toBe(0)
    expect(dayOf(47.5, 23, 25)).toBe(1)
  })

  it('puts midnight in one day\'s window only', () => {
    expect(dayOf(24, 0, 24)).toBe(1)
    expect(dayOf(24, 23, 24)).toBe(0)
  })
})

describe('inTimeWindow', () => {
  it('reads a GTFS time by the clock', () => {
    const at = (time: string, start: string, end: string) => inTimeWindow(parseHMS(time), parseTimeWindow(start, end))
    expect(at('24:30:00', '00:00:00', '01:00:00')).toBe(true)
    expect(at('24:30:00', '23:00:00', '01:00:00')).toBe(true)
    expect(at('00:30:00', '23:00:00', '01:00:00')).toBe(true)
    expect(at('25:30:00', '23:00:00', '01:00:00')).toBe(false)
    expect(at('63:17:00', '00:00:00', '24:00:00')).toBe(true)
    expect(at('', '00:00:00', '24:00:00')).toBe(false)
  })
})

describe('formatServiceDate', () => {
  it('formats a yyyy-MM-dd date in local time', () => {
    expect(formatServiceDate('2026-10-19')).toBe('Mon 19, Oct, 2026')
  })

  it('takes another format', () => {
    expect(formatServiceDate('2026-10-19', 'EEE dd, MMM')).toBe('Mon 19, Oct')
  })
})

describe('serviceDayStart', () => {
  const utc = (iso: string) => Date.parse(iso) / 1000

  it('is local midnight on an ordinary day', () => {
    expect(serviceDayStart('2024-01-15', 'America/Los_Angeles')).toBe(utc('2024-01-15T08:00:00Z'))
    expect(serviceDayStart('2024-07-15', 'America/Los_Angeles')).toBe(utc('2024-07-15T07:00:00Z'))
  })

  it('is noon minus twelve hours on a day the clocks change', () => {
    // Noon on 2024-03-10 is in daylight time (UTC-7).
    expect(serviceDayStart('2024-03-10', 'America/Los_Angeles')).toBe(utc('2024-03-10T07:00:00Z'))
  })

  it('places the same local time in different timezones apart', () => {
    expect(serviceDayStart('2024-01-15', 'America/Los_Angeles') - serviceDayStart('2024-01-15', 'America/New_York')).toBe(3 * 3600)
  })

  it('works east of UTC, where local noon is the day before in UTC', () => {
    expect(serviceDayStart('2024-01-15', 'Australia/Sydney')).toBe(utc('2024-01-14T13:00:00Z'))
    expect(serviceDayStart('2024-01-15', 'Pacific/Kiritimati')).toBe(utc('2024-01-14T10:00:00Z'))
  })

  it('counts an unknown timezone as UTC', () => {
    expect(serviceDayStart('2024-01-15', 'Not/AZone')).toBe(utc('2024-01-15T00:00:00Z'))
  })
})
