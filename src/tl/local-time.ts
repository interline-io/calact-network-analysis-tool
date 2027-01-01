// Local time: when a GTFS departure really happens, by its agency's clock.
//
// A departure is stored and counted by its service date and the feed's seconds,
// which pass 24:00:00 after midnight. Comparing real moments, as a transfer
// does, takes its local time: a count of seconds that runs on from one date to
// the next, so Friday's 25:00:00 and Saturday's 01:00:00 are equal. This is the
// only place that converts between the two.

import { SECONDS_PER_DAY, type TimeWindow } from '../core'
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

// The midnight, as a local time, of the calendar date whose time window a local
// time falls in, if any. A window past midnight takes in the start of the next
// date: 00:30 on a Saturday is in Friday's 11 PM to 1 AM.
export function windowMidnight (time: number, { startTime, endTime }: TimeWindow): number | undefined {
  const seconds = time % SECONDS_PER_DAY
  const midnight = time - seconds
  if (seconds >= startTime && seconds <= endTime) {
    return midnight
  }
  return seconds + SECONDS_PER_DAY <= endTime ? midnight - SECONDS_PER_DAY : undefined
}
