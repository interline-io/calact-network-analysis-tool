// Local time: when a GTFS departure really leaves, by its agency's clock.
//
// It counts seconds on from one date to the next, so Friday's 25:00:00 and
// Saturday's 01:00:00 are equal. Convert between service dates and calendar
// dates only here.

import { SECONDS_PER_DAY } from '../core'
import { isoToOrdinal, ordinalToIso } from './feed-version'

// The local time of a GTFS time on a service date (yyyy-MM-dd), or of the
// date's midnight.
export function localTime (serviceDate: string, seconds = 0): number {
  return isoToOrdinal(serviceDate) * SECONDS_PER_DAY + seconds
}

// A local time's calendar date, and its seconds into that date.
export function calendarTime (time: number): { date: string, seconds: number } {
  const day = Math.floor(time / SECONDS_PER_DAY)
  return { date: ordinalToIso(day), seconds: time - day * SECONDS_PER_DAY }
}

// The calendar date of a GTFS time on a service date.
export function calendarDate (serviceDate: string, seconds: number): string {
  return seconds >= 0 && seconds < SECONDS_PER_DAY ? serviceDate : calendarTime(localTime(serviceDate, seconds)).date
}
