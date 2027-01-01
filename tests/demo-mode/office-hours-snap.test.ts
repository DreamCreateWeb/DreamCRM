import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { snapToOfficeHours } from '@/lib/services/demo-clinic/helpers'
import { formatClinicDayTime, clinicDayKey } from '@/lib/format-datetime'

const TZ = 'America/Chicago'
const hour = 60 * 60 * 1000

/** Clinic-local minutes into the day, read the way a schedule row reads it. */
function localMinutes(d: Date): number {
  const [h, m] = d
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
    .split(':')
    .map(Number)
  return h * 60 + m
}

describe('demo visits land in office hours (found driving the schedule, 2027-01-01)', () => {
  // The night it was found: the demo reseeded at 2 AM Central, so "a confirmed
  // cleaning 22 hours out" was a cleaning at MIDNIGHT on the demo schedule.
  const twoAm = new Date('2027-01-01T08:00:00Z') // 2:00 AM Central

  it('a visit at clinic-local midnight moves to a chair time on the SAME day, still ahead of now', () => {
    const midnight = new Date(twoAm.getTime() + 22 * hour)
    expect(formatClinicDayTime(midnight, TZ)).toMatch(/12:00 AM/)
    const snapped = snapToOfficeHours(midnight, twoAm, TZ)
    expect(clinicDayKey(snapped, TZ)).toBe(clinicDayKey(midnight, TZ))
    expect(localMinutes(snapped)).toBe(10 * 60 + 30)
    expect(snapped.getTime()).toBeGreaterThan(twoAm.getTime())
  })

  it('a visit already inside the day is returned untouched', () => {
    const tenAm = new Date('2027-01-02T16:00:00Z') // 10:00 AM Central
    expect(snapToOfficeHours(tenAm, twoAm, TZ)).toBe(tenAm)
  })

  it('every half-hour of a week, past and future, ends up between 8:00 AM and 4:30 PM and on the same side of now', () => {
    for (const now of [twoAm, new Date('2027-01-01T13:00:00Z'), new Date('2027-01-01T20:30:00Z'), new Date('2027-01-02T04:30:00Z')]) {
      for (let half = -7 * 48; half <= 7 * 48; half++) {
        if (half === 0) continue
        const d = new Date(now.getTime() + half * (hour / 2))
        const snapped = snapToOfficeHours(d, now, TZ)
        const mins = localMinutes(snapped)
        expect(mins, `${d.toISOString()} → ${snapped.toISOString()}`).toBeGreaterThanOrEqual(8 * 60)
        expect(mins, `${d.toISOString()} → ${snapped.toISOString()}`).toBeLessThanOrEqual(16 * 60 + 30)
        expect(snapped.getTime() > now.getTime(), `${d.toISOString()} kept its side of now`).toBe(d.getTime() > now.getTime())
        // Never more than one clinic day from where the seed put it.
        expect(Math.abs(snapped.getTime() - d.getTime())).toBeLessThan(33 * hour)
      }
    }
  })

  it('a past visit before opening does not become a future one: it moves to the day before', () => {
    const sixAm = new Date('2027-01-01T12:00:00Z') // 6:00 AM Central
    const fiveAm = new Date(sixAm.getTime() - hour)
    const snapped = snapToOfficeHours(fiveAm, sixAm, TZ)
    expect(snapped.getTime()).toBeLessThan(sixAm.getTime())
    expect(clinicDayKey(snapped, TZ)).toBe('2026-12-31')
  })

  it('two visits at different out-of-hours times do not pile onto one chair time', () => {
    const a = snapToOfficeHours(new Date('2027-01-02T06:00:00Z'), twoAm, TZ) // midnight
    const b = snapToOfficeHours(new Date('2027-01-02T09:00:00Z'), twoAm, TZ) // 3 AM
    expect(localMinutes(a)).not.toBe(localMinutes(b))
  })
})
