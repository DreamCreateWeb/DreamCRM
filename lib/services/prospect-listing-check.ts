import 'server-only'
import { and, gte, inArray, isNotNull, isNull, not, or, sql, type SQL } from 'drizzle-orm'
import { schema } from '@/lib/db'
import { parseVerification } from '@/lib/types/prospecting'

/**
 * "HAS GOOGLE EVER ANSWERED ABOUT THIS PRACTICE?" — the one read of it.
 *
 * The quality score that gates every dial queue gives 35 of its 100 points
 * for a matched Google listing, and the floor (70) cannot be reached without
 * them. So a verification that ran with NO answer from Google — the month's
 * lookup budget was spent, the key was missing, Places was down — does not
 * produce a low-quality practice. It produces a practice nobody has looked
 * at yet. The pass used to write that down as a verdict: `verified_at`
 * stamped, a score in the thirties, band `parked`, and the parked clock
 * (30 days) before anything looked again. A thousand real practices could
 * sit under the floor that way with nothing wrong with any of them, and
 * Call Mode and every cold caller's queue read "nobody to call".
 *
 * A listing signal is SETTLED when Google really answered: `matched`,
 * `no_match` (it answered; the closest listing is somebody else) or
 * `not_found`. Anything else — `unchecked`, or no signal at all — is a
 * question still open:
 *   - `verifyProspect` writes NO verdict for a row whose listing is open
 *     when the lookup cannot run (it leaves the row exactly as it was);
 *   - the sweep's first bucket takes open rows whatever `verified_at` says,
 *     so the rows the old behaviour parked are looked at again as soon as
 *     a lookup is available;
 *   - the "waiting on Google" counts on the owner's screens count them.
 * A settled row is different: its listing answer stands, and a pass without
 * a lookup still refreshes the free signals (registry, website, phone).
 *
 * A request that was MADE and failed leaves the attempt on the row and
 * holds it out of the crons for a day — see THE RETRY HOLD below.
 */

export const SETTLED_LISTING_STATUSES = ['matched', 'no_match', 'not_found'] as const

/** The pure twin — for a row already in hand. It reads the PARSED signal,
 *  the one the verify pass would carry forward: a signal too broken to
 *  carry is not an answer on file. */
export function listingSettled(verification: unknown): boolean {
  const status = parseVerification(verification).places?.status ?? ''
  return (SETTLED_LISTING_STATUSES as readonly string[]).includes(status)
}

// Built per call, never at module load: importing this file must not read
// the schema (a test that mocks `@/lib/db` thinly still imports its way here
// through lib/services/prospecting.ts).
const listingStatus = () => sql<string | null>`${schema.prospect.verification}->'places'->>'status'`

/** Google answered about this row's listing at least once. */
export function listingSettledWhere(): SQL {
  return inArray(listingStatus(), [...SETTLED_LISTING_STATUSES]) as SQL
}

/** No answer on file — never asked, or asked while the lookup could not run.
 *  (A NULL status is "not in the list" here, which a bare NOT IN is not.) */
export function listingOpenWhere(): SQL {
  return or(isNull(listingStatus()), not(inArray(listingStatus(), [...SETTLED_LISTING_STATUSES]))) as SQL
}

/**
 * Enriched, and still owed its first real look: never verified, or verified
 * without an answer from Google. The sweep's first bucket and the
 * "waiting on their Google check" counts both read this.
 */
export function needsFirstLookWhere(): SQL {
  return and(isNotNull(schema.prospect.enrichedAt), or(isNull(schema.prospect.verifiedAt), listingOpenWhere())) as SQL
}

// ─────────────────────────────────────────────────────────────────────────────
// THE RETRY HOLD — "asked, and Google failed to answer"
//
// Writing no verdict has a cost if nothing else is written either: the row
// stays at the head of its queue, is asked first on the next tick, fails
// again, and — because one failure stops a tick asking — nothing behind it
// is ever looked at. One practice Google cannot answer about would jam the
// whole engine and spend a lookup every half hour doing it.
//
// So a FAILED request leaves one thing on the row: the attempt, as the
// listing signal (`unchecked`, the reason, the time). It is not a verdict —
// no `verified_at`, no score, no band — and the listing stays open. The
// crons then leave that row alone for LISTING_RETRY_HOURS: it is asked
// about again tomorrow, and everything behind it is asked about today. A
// person pressing "Verify now" is not held.
// ─────────────────────────────────────────────────────────────────────────────

/** How long the crons wait before asking Google again about a practice it
 *  failed to answer about. Bounds one unanswerable row to a lookup a day. */
export const LISTING_RETRY_HOURS = 24

export function listingRetryCutoff(now: Date): Date {
  return new Date(now.getTime() - LISTING_RETRY_HOURS * 60 * 60 * 1000)
}

const listingCheckedAt = () => sql<string | null>`${schema.prospect.verification}->'places'->>'checkedAt'`

/**
 * Google failed to answer about this row inside the retry window. Every
 * signal's `checkedAt` is `Date#toISOString()` (one fixed-width UTC shape),
 * so the text comparison is a time comparison — and unlike a cast it cannot
 * throw on a malformed value.
 */
export function listingRetryHeldWhere(retryCutoff: Date): SQL {
  return and(listingOpenWhere(), isNotNull(listingCheckedAt()), gte(listingCheckedAt(), retryCutoff.toISOString())) as SQL
}

/** The words a failed request leaves on the listing signal. */
export function placesFailureDetail(error: string): string {
  return error === 'auth'
    ? 'Google refused the Places key'
    : error === 'not_configured'
      ? 'Google Places is not configured'
      : 'Google Places was unreachable'
}

/** The row's `verification` with the failed attempt recorded on the listing
 *  signal — every other signal on it untouched. */
export function withListingAttempt(verification: unknown, error: string, now: Date): Record<string, unknown> {
  const base = verification && typeof verification === 'object' && !Array.isArray(verification) ? (verification as Record<string, unknown>) : {}
  return {
    ...base,
    places: { status: 'unchecked', detail: placesFailureDetail(error), checkedAt: now.toISOString(), source: 'places' },
  }
}
