/**
 * A date box + a time box on a staff screen mean the PRACTICE's clock.
 * `clinicWallTimeInstant` is the write side (day + HH:MM → instant) and
 * `clinicTimeValue` the read side; they must round-trip in every zone and on
 * the days a clock changes, whatever clock the process itself runs on.
 */
import { describe, it, expect } from 'vitest'
import { clinicTimeValue, clinicWallTimeInstant } from '@/lib/clinic-timezone'

describe('clinicWallTimeInstant', () => {
  it('reads the time on the clinic’s clock, not the process’s', () => {
    expect(clinicWallTimeInstant('2027-01-14', '09:10', 'America/Chicago')?.toISOString()).toBe('2027-01-14T15:10:00.000Z')
    expect(clinicWallTimeInstant('2027-01-14', '09:10', 'America/Los_Angeles')?.toISOString()).toBe('2027-01-14T17:10:00.000Z')
    // Summer: Central is UTC−5.
    expect(clinicWallTimeInstant('2027-07-14', '09:10', 'America/Chicago')?.toISOString()).toBe('2027-07-14T14:10:00.000Z')
    // An evening time lands on the NEXT UTC day and is still the clinic's 14th.
    expect(clinicWallTimeInstant('2027-01-14', '19:30', 'Pacific/Honolulu')?.toISOString()).toBe('2027-01-15T05:30:00.000Z')
  })

  it('is right on both sides of a clock change', () => {
    // 2027-03-14: clocks spring forward at 2 AM Central.
    expect(clinicWallTimeInstant('2027-03-14', '01:30', 'America/Chicago')?.toISOString()).toBe('2027-03-14T07:30:00.000Z')
    expect(clinicWallTimeInstant('2027-03-14', '08:00', 'America/Chicago')?.toISOString()).toBe('2027-03-14T13:00:00.000Z')
    // 2027-11-07: clocks fall back.
    expect(clinicWallTimeInstant('2027-11-07', '08:00', 'America/Chicago')?.toISOString()).toBe('2027-11-07T14:00:00.000Z')
  })

  it('falls back to the default zone and refuses a malformed day or time', () => {
    expect(clinicWallTimeInstant('2027-01-14', '09:00', null)?.toISOString()).toBe('2027-01-14T14:00:00.000Z')
    expect(clinicWallTimeInstant('14/01/2027', '09:00', 'America/Chicago')).toBeNull()
    expect(clinicWallTimeInstant('2027-01-14', '9am', 'America/Chicago')).toBeNull()
    expect(clinicWallTimeInstant('2027-01-14', '24:00', 'America/Chicago')).toBeNull()
    expect(clinicWallTimeInstant('2027-01-14', '', 'America/Chicago')).toBeNull()
  })
})

describe('clinicTimeValue', () => {
  it('round-trips with clinicWallTimeInstant in every offered zone', () => {
    for (const tz of ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu']) {
      for (const day of ['2027-01-14', '2027-03-14', '2027-07-04', '2027-11-07']) {
        for (const time of ['00:00', '07:45', '12:00', '16:30', '23:59']) {
          const at = clinicWallTimeInstant(day, time, tz)!
          expect(clinicTimeValue(at, tz), `${tz} ${day} ${time}`).toBe(time)
        }
      }
    }
  })
})
