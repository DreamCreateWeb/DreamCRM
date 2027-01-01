import 'server-only'
import { clinicDayStart } from '@/lib/clinic-timezone'

// Tiny pure helpers shared by the seed data and the seeders.

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}


export function phoneNumber(): string {
  return `(512) 555-${String(1000 + Math.floor(Math.random() * 9000))}`
}

/**
 * Round a Date down to the nearest :00 or :30 minute boundary. Used when
 * seeding demo appointments so times look like a real clinic schedule
 * regardless of when the seeder runs.
 */
export function snapToHalfHour(d: Date): Date {
  const r = new Date(d)
  r.setMinutes(r.getMinutes() < 30 ? 0 : 30, 0, 0)
  return r
}

/** The demo clinic's timezone — the one `clinic_profile.timezone` is seeded with. */
export const DEMO_TIME_ZONE = 'America/Chicago'

/** The demo schedule's day: first chair time 8:00 AM, last start 4:30 PM. */
const FIRST_START_MIN = 8 * 60
const LAST_START_MIN = 16 * 60 + 30
const SLOT_MIN = 30
const SLOT_SHIFT = 5
const SLOTS_PER_DAY = (LAST_START_MIN - FIRST_START_MIN) / SLOT_MIN + 1

/**
 * Move a seeded visit that lands outside office hours to a chair time on the
 * SAME clinic-local day.
 *
 * Every demo visit is "now ± an offset", and the demo reseeds on every deploy
 * — so a deploy at 2 AM put tomorrow's cleaning at midnight and a filling at
 * 3 AM (found driving the schedule, 2027-01-01). A visit already inside the
 * day is returned untouched; one outside it takes a slot derived from its own
 * time, so two visits do not pile onto one chair time and a reseed at the same
 * hour gives the same schedule.
 *
 * It never changes which side of `now` a visit is on — the seed's meaning
 * ("a confirmed visit tomorrow", "a past visit nobody marked") rides on that.
 * If the in-hours time on the same day would cross `now`, the visit moves one
 * clinic day further in its own direction instead.
 */
export function snapToOfficeHours(d: Date, now: Date, timeZone: string = DEMO_TIME_ZONE): Date {
  const minutes = Math.round((d.getTime() - clinicDayStart(d, timeZone).getTime()) / 60_000)
  if (minutes >= FIRST_START_MIN && minutes <= LAST_START_MIN) return d
  // Offset so the commonest case — a visit seeded on the hour at midnight —
  // lands mid-morning rather than stacking on the 8:00 opening slot.
  const slot = (Math.floor(minutes / SLOT_MIN) + SLOT_SHIFT) % SLOTS_PER_DAY
  const onDay = (dayOffset: number) =>
    new Date(clinicDayStart(d, timeZone, dayOffset).getTime() + (FIRST_START_MIN + slot * SLOT_MIN) * 60_000)
  const wasFuture = d.getTime() > now.getTime()
  const sameDay = onDay(0)
  if (wasFuture && sameDay.getTime() <= now.getTime()) return onDay(1)
  if (!wasFuture && sameDay.getTime() > now.getTime()) return onDay(-1)
  return sameDay
}
