import 'server-only'
import { and, inArray, isNotNull, isNull, not, or, sql, type SQL } from 'drizzle-orm'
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
 */

export const SETTLED_LISTING_STATUSES = ['matched', 'no_match', 'not_found'] as const

/** The pure twin — for a row already in hand. It reads the PARSED signal,
 *  the one the verify pass would carry forward: a signal too broken to
 *  carry is not an answer on file. */
export function listingSettled(verification: unknown): boolean {
  const status = parseVerification(verification).places?.status ?? ''
  return (SETTLED_LISTING_STATUSES as readonly string[]).includes(status)
}

const listingStatus = sql<string | null>`${schema.prospect.verification}->'places'->>'status'`

/** Google answered about this row's listing at least once. */
export function listingSettledWhere(): SQL {
  return inArray(listingStatus, [...SETTLED_LISTING_STATUSES]) as SQL
}

/** No answer on file — never asked, or asked while the lookup could not run.
 *  (A NULL status is "not in the list" here, which a bare NOT IN is not.) */
export function listingOpenWhere(): SQL {
  return or(isNull(listingStatus), not(inArray(listingStatus, [...SETTLED_LISTING_STATUSES]))) as SQL
}

/**
 * Enriched, and still owed its first real look: never verified, or verified
 * without an answer from Google. The sweep's first bucket and the
 * "waiting on their Google check" counts both read this.
 */
export function needsFirstLookWhere(): SQL {
  return and(isNotNull(schema.prospect.enrichedAt), or(isNull(schema.prospect.verifiedAt), listingOpenWhere())) as SQL
}
