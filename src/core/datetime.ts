import { addDays, endOfYesterday, isValid, nextMonday, parse, format, set } from 'date-fns'

const dateFmt = 'yyyy-MM-dd'
const timeFmt = 'HH:mm:ss'

/**
 * Normalize a date by removing its time component (sets time to '00:00:00').
 * @param d - Date object to normalize as date only, no time
 * @returns Normalized date object, or undefined if the input is not a valid date
 */
export function normalizeDate (d: Date | undefined): Date | undefined {
  return isValid(d) ? set(d!, { hours: 0, minutes: 0, seconds: 0, milliseconds: 0 }) : undefined
}

/**
 * Normalize a time by removing its date component (sets date to '2020-01-01').
 * (removes any milliseconds too)
 * @param d - Date object to normalize as a time only, no date
 * @returns Normalized date object, or undefined if the input is not a valid date
 */
export function normalizeTime (d: Date | undefined): Date | undefined {
  return isValid(d) ? set(d!, { year: 2020, month: 0, date: 1, milliseconds: 0 }) : undefined
}

/**
 * Parse a date string in yyyy-MM-dd format to a Date object.
 * @param s - Date string in yyyy-MM-dd format
 * @returns Date object or undefined if parsing fails
 */
export function parseDate (s: string | undefined): Date | undefined {
  let d
  if (s) {
    d = parse(s, dateFmt, new Date())
  }
  return normalizeDate(d)
}

/**
 * A calendar date from a config, as distinct from an instant.
 *
 * `yyyy-MM-dd` is parsed at local midnight, so `fmtDate` renders the same day
 * back whatever zone the runtime is in. `new Date('2026-08-24')` reads UTC
 * midnight instead, which is the day before anywhere west of Greenwich: the
 * CLI running in Pacific would analyse the 23rd for a config saying the 24th.
 *
 * A Date or full timestamp is passed through unchanged. Only the client that
 * produced it knows which calendar day it meant, which is why configs should
 * carry dates as `yyyy-MM-dd`; see withCalendarDates.
 */
export function parseCalendarDate (value: Date | string | undefined): Date | undefined {
  if (value === undefined || value === null) {
    return undefined
  }
  if (typeof value === 'string' && dateOnlyPattern.test(value)) {
    return parseDate(value)
  }
  const d = new Date(value.valueOf())
  return isValid(d) ? d : undefined
}

const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/

/**
 * A config ready for the wire, with every Date rendered as `yyyy-MM-dd`.
 *
 * Configs carry calendar dates a user picked, never instants. Serializing a
 * Date gives an instant, so the day it lands on depends on both the browser's
 * zone and the server's: a browser at UTC+9 picking the 24th sends
 * `2026-08-23T15:00:00Z`, and a UTC server reads the 23rd. Sending the day
 * itself removes both zones from the question.
 */
export function withCalendarDates<T> (value: T): T {
  if (value instanceof Date) {
    return fmtDate(value) as unknown as T
  }
  if (Array.isArray(value)) {
    return value.map(withCalendarDates) as unknown as T
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = withCalendarDates(v)
    }
    return out as T
  }
  return value
}

/**
 * Format a Date object to a string.
 * Also handles string inputs (e.g. from JSON deserialization where Date objects become strings).
 * @param d - Date object to format
 * @param fmt - Format string (defaults to yyyy-MM-dd)
 * @returns Formatted date string or empty string if date is invalid
 */
export function fmtDate (d: Date | string | undefined, fmt: string = dateFmt): string {
  if (!d) { return '' }
  const date = d instanceof Date ? d : new Date(d)
  return isValid(date) ? format(date, fmt) : ''
}

// A date range as the app describes a query's: "2026-12-07 to 2026-12-13", or
// one date when the range is a single day
export function fmtDateRange (start: Date | string | undefined, end: Date | string | undefined): string {
  const s = typeof start === 'string' ? start : fmtDate(start)
  const e = typeof end === 'string' ? end : fmtDate(end)
  if (s && e && s !== e) {
    return `${s} to ${e}`
  }
  return s || e
}

/**
 * Parse a time string in HH:mm:ss format to a Date object.
 * @param s - Time string in HH:mm:ss format
 * @returns Date object with time set or undefined if parsing fails
 */
export function parseTime (s: string | undefined): Date | undefined {
  let d
  if (s) {
    d = parse(s, timeFmt, new Date(2020, 0, 1))
  }
  return normalizeTime(d)
}

/**
 * Format a Date object to a time string.
 * Also handles string inputs (e.g. from JSON deserialization where Date objects become strings).
 * @param d - Date object to format
 * @param fmt - Format string (defaults to HH:mm:ss)
 * @returns Formatted time string or empty string if date is invalid
 */
export function fmtTime (d: Date | string | undefined, fmt: string = timeFmt): string {
  if (!d) { return '' }
  const date = d instanceof Date ? d : new Date(d)
  return isValid(date) ? format(date, fmt) : ''
}

/**
 * Try to convert the given unknown-typed value to a date.
 * @param val - value to treat as a date
 * @returns Date object or undefined if val is not a valid date
 */
export function asDate (val: unknown): Date | undefined {
  if (typeof val === 'string') {
    return parseDate(val)
  } else if (val instanceof Date) {
    return normalizeDate(val)
  }
  return undefined
}

/**
 * Try to convert the given unknown-typed value to a time.
 * @param val - value to treat as a time
 * @returns Date object or undefined if val is not a valid time
 */
export function asTime (val: unknown): Date | undefined {
  if (typeof val === 'string') {
    return parseTime(val)
  } else if (val instanceof Date) {
    return normalizeTime(val)
  }
  return undefined
}

/**
 * Try to convert the given unknown-typed value to a date string.
 * Basically, look for a valid date, then put it into our preferred date string format.
 * @param val - value to turn into a date string
 * @returns date string as 'yyyy-MM-dd', or undefined if val is not a valid date
 */
export function asDateString (val: unknown): string | undefined {
  return fmtDate(asDate(val)) || undefined
}

/**
 * Try to convert the given unknown-typed value to a time string.
 * Basically, look for a valid time, then put it into our preferred time string format.
 * @param val - value to turn into a time string
 * @returns time string as 'HH:mm:ss', or undefined if val is not a valid time
 */
export function asTimeString (val: unknown): string | undefined {
  return fmtTime(asTime(val)) || undefined
}

/**
 * Get current date in local timezone as a normalized date.
 * @returns Date object representing today at 00:00:00 local time
 */
export function getLocalDateNoTime (): Date {
  return normalizeDate(new Date()) as Date
}

// The Feed Archive modal allows a much wider analysis window than the Query
// panel's inline date pickers, for use with imported historical feed versions
// (#223). Shared between the modal's pickers and the Query panel's validation
// so a range set in the modal is never rejected outside it.
//
// The floor is the start of the Feed Archive's holdings — hardcoded for now;
// it may move earlier as historical archive imports extend further back.
export const FEED_ARCHIVE_MIN_DATE = '2016-01-01'
export const WIDE_DATE_YEARS_FORWARD = 2

export function wideMinAllowedDate (): Date {
  return parseDate(FEED_ARCHIVE_MIN_DATE)!
}

export function wideMaxAllowedDate (): Date {
  const d = getLocalDateNoTime()
  d.setFullYear(d.getFullYear() + WIDE_DATE_YEARS_FORWARD)
  return d
}

// Default analysis window: next Monday through the following Sunday. Shared
// by the URL-backed scenario-input getters and the Feed Archive modal's
// Reset action so both agree on what "default" means.
// endOfYesterday() so that if today is Monday, nextMonday returns today (not next week).
// normalizeDate strips the time component so the date serializes consistently across timezones.
export function defaultStartDate (): Date {
  return normalizeDate(nextMonday(endOfYesterday()))!
}

export function defaultEndDate (start: Date): Date {
  return addDays(start, 6)
}

/**
 * Whether an end date is valid for a date range: on or after the start date,
 * comparing date portions only. In single-day mode there is no separate end
 * date to validate. Shared by the Query panel and the Feed Archive modal so
 * the invariant can't drift.
 */
export function validEndDate (start: Date | undefined, end: Date | undefined, singleDay: boolean): boolean {
  if (singleDay) {
    return true
  }
  const s = normalizeDate(start)
  const e = normalizeDate(end)
  if (!s || !e) {
    return false
  }
  return e >= s
}

/**
 * Get current date in UTC timezone with time set to midnight.
 * @returns Date object representing today at 00:00:00 UTC
 */
export function getUTCDateNoTime (): Date {
  const now = new Date()
  return new Date(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
}

/**
 * Parse a time string in HH:mm:ss format to seconds since midnight
 * @param value - Time string in HH:mm:ss format
 * @returns Total seconds since midnight, or -1 if parsing fails
 */
export function parseHMS (value: string | null | undefined): number {
  const a = (value || '').split(':').map((s) => {
    return Number.parseInt(s)
  })
  if (a.length !== 3 || a.some(Number.isNaN)) {
    return -1
  }
  return a[0]! * 3600 + a[1]! * 60 + a[2]!
}

// One formatter per timezone: building one is far slower than using it.
const zoneFormatters = new Map<string, Intl.DateTimeFormat | null>()

function zoneFormatter (timeZone: string): Intl.DateTimeFormat | null {
  let f = zoneFormatters.get(timeZone)
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      })
    } catch {
      f = null
    }
    zoneFormatters.set(timeZone, f)
  }
  return f
}

// Seconds the timezone is ahead of UTC at a moment, in Unix milliseconds.
function zoneOffsetSeconds (timeZone: string, ms: number): number {
  const f = zoneFormatter(timeZone)
  if (!f) {
    return 0
  }
  const parts: Record<string, number> = {}
  for (const part of f.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value)
    }
  }
  const local = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!)
  return Math.round((local - Math.floor(ms / 1000) * 1000) / 1000)
}

/**
 * The moment a GTFS service day starts, in Unix seconds: noon minus twelve
 * hours, local time, as GTFS measures stop times from. Adding a stop time's
 * seconds gives the moment it departs, so times past 24:00:00 and duplicates
 * published in other timezones compare directly. An unknown timezone counts
 * as UTC.
 * @param date - Service date as `yyyy-MM-dd`
 * @param timeZone - IANA timezone, such as the agency's agency_timezone
 */
export function serviceDayStart (date: string, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const noonUtc = Date.UTC(y!, m! - 1, d!, 12)
  // Local noon is noon UTC less the offset. The offset at noon UTC can differ
  // from the one at local noon across a change, so it is read again there.
  const guess = noonUtc - zoneOffsetSeconds(timeZone, noonUtc) * 1000
  return noonUtc / 1000 - zoneOffsetSeconds(timeZone, guess) - 12 * 3600
}

/**
 * Convert a Date object (representing a time) to seconds since midnight
 * @param time - Date object representing a time of day
 * @returns Seconds since midnight (0-86399), or undefined if time is undefined
 */
export function dateToSeconds (time: Date | undefined): number | undefined {
  if (!time) { return undefined }
  return time.getHours() * 3600 + time.getMinutes() * 60 + time.getSeconds()
}

// Seconds in a day, as GTFS times count them.
export const SECONDS_PER_DAY = 86400

// A time-of-day window on a date, in seconds since that date's midnight. An end
// past 24:00 falls on the next day.
export interface TimeWindow {
  startTime: number
  endTime: number
}

// An end no later than the start is on the next day: 23:00 to 01:00 runs past
// midnight, and 00:00 to 00:00 is all day.
function timeWindow (startTime: number, endTime: number): TimeWindow {
  return { startTime, endTime: endTime > startTime ? endTime : endTime + SECONDS_PER_DAY }
}

// A time-of-day window from its bounds: all day where a bound is not set.
export function timeWindowSeconds (start: Date | undefined, end: Date | undefined): TimeWindow {
  return timeWindow(dateToSeconds(start) ?? 0, dateToSeconds(end) ?? SECONDS_PER_DAY)
}

// The same from HH:mm:ss strings.
export function parseTimeWindow (start: string | undefined, end: string | undefined): TimeWindow {
  return timeWindow(parseHMS(start || '00:00:00'), parseHMS(end || '24:00:00'))
}

// The midnight of the day whose time window holds a time, if any, for a count of
// seconds that runs on from one day to the next. A window past midnight takes in
// the start of the next day: 24:30:00 is in the first day's 11 PM to 1 AM.
export function windowMidnight (time: number, { startTime, endTime }: TimeWindow): number | undefined {
  const clock = time % SECONDS_PER_DAY
  const midnight = time - clock
  if (clock >= startTime && clock <= endTime) {
    return midnight
  }
  return clock + SECONDS_PER_DAY <= endTime ? midnight - SECONDS_PER_DAY : undefined
}

// Whether a GTFS time falls in a window by the clock: 24:30:00 is in a window
// from 00:00 to 01:00.
export function inTimeWindow (seconds: number, timeWindow: TimeWindow): boolean {
  return seconds >= 0 && windowMidnight(seconds, timeWindow) !== undefined
}

// A yyyy-MM-dd date as "Mon 19, Oct, 2026", or in another date-fns format.
export function formatServiceDate (dateStr: string, fmt = 'EEE dd, MMM, yyyy'): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  return format(new Date(y!, m! - 1, d!), fmt)
}

/**
 * Render seconds-since-midnight as a GTFS-style HH:MM time.
 * Does NOT wrap at 24h — a value of 25:30:00 renders as "25:30" to preserve
 * after-midnight service day semantics. Use a separate helper if wall-clock
 * rendering is needed later.
 */
export function formatGtfsTime (value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return ''
  }
  const h = Math.floor(value / 3600)
  const m = Math.floor((value % 3600) / 60)
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`
}

/**
 * Like `formatGtfsTime` but includes seconds: HH:MM:SS.
 * Does NOT wrap at 24h — preserves GTFS after-midnight semantics.
 */
export function formatGtfsTimeFull (value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return ''
  }
  const total = Math.floor(value)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

/**
 * Render a duration in seconds with humanized, self-labeling units
 * (e.g. 570 → "9m 30s", 9900 → "2h 45m", 3600 → "1h", 45 → "45s"). Zero
 * components are dropped; a zero-length duration renders as "0s". The unit
 * suffixes are what keep a sub-hour value (e.g. "9m 30s") from being misread
 * as hours when it sits beside multi-hour values in a table column — unlike a
 * clock-style HH:MM:SS, which is reserved for actual times of day
 * (formatGtfsTimeFull).
 */
export function formatDuration (value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return ''
  }
  const total = Math.round(value)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const parts: string[] = []
  if (h > 0) {
    parts.push(`${h}h`)
  }
  if (m > 0) {
    parts.push(`${m}m`)
  }
  if (s > 0) {
    parts.push(`${s}s`)
  }
  return parts.length > 0 ? parts.join(' ') : '0s'
}
