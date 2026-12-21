/**
 * CALL READINESS — pure.
 *
 * "Nobody to call right now" is not an answer when a thousand practices sit
 * in the engine. Every empty dial surface — Call Mode, the callers page, a
 * cold caller's own queue — reads one count of where those practices
 * actually are (`getCallReadiness`, lib/services/prospect-readiness.ts) and
 * says it in plain words, with the one lever that moves it. This file is
 * the words; the service is the counting.
 *
 * The stages, in the order a practice passes through them:
 *   notLookedUp     discovered, not enriched yet
 *   waitingOnGoogle enriched, but Google has never answered about its
 *                   listing (lib/services/prospect-listing-check.ts)
 *   belowFloor      checked, and scored under the quality bar
 *   parked          checked, and set down — a dead number, a closed
 *                   listing, a website that is gone
 *   heldByCallers   in a cold caller's queue
 *   ready           what a queue can serve this minute
 *   onHold          clears the bar, nobody holds it, and still not up for
 *                   a cold call — a hand-raiser or a follow-up that is the
 *                   owner's, a release's short break, no number to dial
 *   setAside        a verdict took it out: a chain, a closed practice, a
 *                   practice that said no or asked not to be contacted
 *
 * A RESTING practice (P-03 — nobody has touched it in 90 days) is counted
 * in whichever of the stages it sits in: a cold caller's fill takes it and
 * wakes it, so it is on the way to a queue like any other.
 */

export interface CallReadiness {
  /** `config.qualityFloor` — the bar a practice must clear to be dialled cold. */
  floor: number
  ready: number
  heldByCallers: number
  notLookedUp: number
  waitingOnGoogle: number
  belowFloor: number
  parked: number
  /** At or above the bar, unheld, and not in the pool right now. */
  onHold: number
  /** Disqualified, suppressed or not interested. */
  setAside: number
  places: { configured: boolean; used: number; budget: number }
  /** The engine's master switch is off: nothing is discovered, enriched or checked. */
  engineOff: boolean
}

export const PROSPECTING_SETTINGS_HREF = '/platform/prospecting/settings'

const n = (v: number) => v.toLocaleString('en-US')
const practices = (v: number) => `${n(v)} practice${v === 1 ? '' : 's'}`

export type ReadinessCause = 'engine_off' | 'not_configured' | 'budget' | 'working' | 'floor' | null

export interface ReadinessStory {
  /** Where the practices are — one short clause each, only the non-zero ones. */
  counts: string[]
  cause: ReadinessCause
  /** The sentence that says why, and what moves it. Null when there is nothing in the engine at all. */
  because: string | null
  /** True when the sentence points at Settings. */
  settings: boolean
}

/** The lookups budget is spent for the month. */
export function placesBudgetSpent(r: Pick<CallReadiness, 'places'>): boolean {
  return r.places.configured && r.places.used >= r.places.budget
}

/**
 * The owner's read of an empty (or thin) dial surface. The cause is the
 * FIRST thing standing between the waiting practices and a queue: the
 * switch, the key, the budget — else the engine is simply still working
 * through them — else the only practices left are under the bar.
 */
export function readinessStory(r: CallReadiness): ReadinessStory {
  const counts: string[] = []
  if (r.notLookedUp > 0) counts.push(`${practices(r.notLookedUp)} not looked up yet`)
  if (r.waitingOnGoogle > 0) counts.push(`${n(r.waitingOnGoogle)} waiting on their Google check`)
  if (r.belowFloor > 0) counts.push(`${n(r.belowFloor)} checked and scored under your quality bar of ${r.floor}`)
  if (r.parked > 0) counts.push(`${n(r.parked)} parked — a dead number, a closed listing or a website that is gone`)
  if (r.heldByCallers > 0) counts.push(`${n(r.heldByCallers)} already in a caller’s queue`)
  if (r.onHold > 0)
    counts.push(
      `${n(r.onHold)} above your bar but not up for a cold call right now — yours to follow up, on a short break after a caller let them go, or with no number to dial`,
    )
  if (r.setAside > 0) counts.push(`${n(r.setAside)} set aside — chains, closed practices, or practices that said no`)

  const waiting = r.notLookedUp + r.waitingOnGoogle
  if (waiting > 0 && r.engineOff) {
    return {
      counts,
      cause: 'engine_off',
      because:
        'The engine is switched off, so nothing is being looked up or checked. Switch it on in Settings and they start landing here on their own.',
      settings: true,
    }
  }
  if (waiting > 0 && !r.places.configured) {
    return {
      counts,
      cause: 'not_configured',
      because: 'Google lookups are not set up on this server, so no practice can be checked yet.',
      settings: false,
    }
  }
  if (waiting > 0 && placesBudgetSpent(r)) {
    return {
      counts,
      cause: 'budget',
      because: `This month’s Google lookups are used up (${n(r.places.used)} of ${n(r.places.budget)}), so nothing more can be checked until next month — unless you raise the limit in Settings.`,
      settings: true,
    }
  }
  if (waiting > 0) {
    return {
      counts,
      cause: 'working',
      because: 'The engine checks a few dozen every half hour, so they start landing here on their own.',
      settings: false,
    }
  }
  if (r.belowFloor > 0) {
    return {
      counts,
      cause: 'floor',
      because: `Everything that has been checked scored under your quality bar of ${r.floor}. Lower the bar in Settings to bring some of them in.`,
      settings: true,
    }
  }
  return { counts, cause: null, because: null, settings: false }
}

/**
 * What a COLD CALLER reads when a fill added nothing. They are told what is
 * true and theirs to know — how many practices are still being checked —
 * and never the owner's budget, switches or bar.
 */
export function callerFillNothingLine(stillBeingChecked: number): string {
  return stillBeingChecked > 0
    ? `Nothing ready to add yet — ${practices(stillBeingChecked)} still being checked. They land in your queue as they clear.`
    : 'Nothing left to add right now — ask Dream Create to top up the list.'
}

/** The drawer's words when "Verify now" wrote nothing because Google could
 *  not be asked (the reasons are `VerifyWaitReason`). */
export const VERIFY_WAIT_WORDS: Record<string, string> = {
  places_budget:
    'This month’s Google lookups are used up, so there is nothing to check this practice against yet. Raise the limit in Settings and verify again — nothing was changed.',
  places_not_configured: 'Google lookups are not set up on this server, so the listing cannot be checked. Nothing was changed.',
  places_unavailable: 'Google did not answer just now. Nothing was changed — try again in a few minutes.',
}
