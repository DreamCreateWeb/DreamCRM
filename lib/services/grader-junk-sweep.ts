import 'server-only'
import { and, desc, eq, inArray, isNotNull, isNull, notExists, sql } from 'drizzle-orm'
import { db, schema } from '@/lib/db'
import { GRADER_JUNK_REASON, GRADER_JUNK_SENTENCE, isJunkGraderProspect } from '@/lib/grader-junk'

/**
 * THE JUNK SWEEP — sets aside the grader submissions that were never a
 * practice (`lib/grader-junk.ts` is the one definition).
 *
 * The form now refuses them at the door; this is for the ones already in:
 * hundreds of random-string "hand-raisers" on the owner's call list, each
 * still owed two follow-up emails to an address that never asked for one.
 * A row is set aside only when BOTH halves hold — the engine never tied it
 * to anything real (no registry number, no Google listing on the row, and
 * no grade run of its that matched one), and what was typed is junk by
 * shape. A real practice with a mistyped state keeps its seat.
 *
 * Set aside, never deleted: `status = 'disqualified'`, `suppressed_reason =
 * 'junk'`, the plain sentence in `quality_reasons`. That takes it off the
 * call list, out of every queue and out of the funnel's counts, and
 * `promoteProspectByEmail` will not bring a disqualified row back. Its
 * grade rows are stamped so the nurture cron does not even consider them.
 *
 * Rides the enrich cron, outside the kill switch (it spends nothing and
 * sends nothing). Idempotent — a second pass finds nothing to do.
 */

/** Statuses a junk row can be sitting in: the list it landed on, or resting
 *  after ninety quiet days. */
const SWEPT_STATUSES = ['call_list', 'dormant'] as const

/** Rows read in one pass. The read is four short columns; the cap only
 *  bounds a pathological backlog (the next tick takes the rest). */
export const JUNK_SWEEP_SCAN_CAP = 5000
const UPDATE_CHUNK = 500

/** The grader-minted rows the engine never tied to anything real — the
 *  shape test then decides which of them are junk. Rendered for real in
 *  tests/prospecting/grader-junk-sql.test.ts. */
export function graderJunkCandidateWhere() {
  const p = schema.prospect
  const g = schema.practiceGrade
  return and(
    eq(p.emailSource, 'grader'),
    eq(p.intentSignal, 'grader_run'),
    inArray(p.status, [...SWEPT_STATUSES]),
    isNull(p.googlePlaceId),
    isNull(p.npiNumber),
    notExists(
      db
        .select({ one: sql`1` })
        .from(g)
        .where(and(eq(g.prospectId, p.id), isNotNull(g.placeId))),
    ),
  )
}

/**
 * Of these prospects, the ones a grade run of theirs matched to a Google
 * listing — the "something real stands behind it" half, for a reader that
 * already holds the rows (the call list drops junk at read time by the same
 * two halves this sweep uses).
 */
export async function prospectsAGradeRunFound(prospectIds: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  const g = schema.practiceGrade
  for (let i = 0; i < prospectIds.length; i += UPDATE_CHUNK) {
    const rows = await db
      .selectDistinct({ prospectId: g.prospectId })
      .from(g)
      .where(and(inArray(g.prospectId, prospectIds.slice(i, i + UPDATE_CHUNK)), isNotNull(g.placeId)))
    for (const r of rows) if (r.prospectId) found.add(r.prospectId)
  }
  return found
}

export interface JunkSweepResult {
  scanned: number
  setAside: number
}

export async function sweepGraderJunk(opts: { now?: Date; scanCap?: number } = {}): Promise<JunkSweepResult> {
  const now = opts.now ?? new Date()
  const p = schema.prospect
  const candidates = await db
    .select({
      id: p.id,
      name: p.name,
      city: p.city,
      state: p.state,
      emailSource: p.emailSource,
      intentSignal: p.intentSignal,
      googlePlaceId: p.googlePlaceId,
      npiNumber: p.npiNumber,
    })
    .from(p)
    .where(graderJunkCandidateWhere())
    .orderBy(desc(p.intentAt))
    .limit(opts.scanCap ?? JUNK_SWEEP_SCAN_CAP)

  const junkIds = candidates.filter(isJunkGraderProspect).map((r) => r.id)
  let setAside = 0
  for (let i = 0; i < junkIds.length; i += UPDATE_CHUNK) {
    const ids = junkIds.slice(i, i + UPDATE_CHUNK)
    const rows = await db
      .update(p)
      .set({
        status: 'disqualified',
        suppressedReason: GRADER_JUNK_REASON,
        suppressedAt: now,
        dormantFromStatus: null,
        qualityScore: 0,
        qualityBand: 'parked',
        qualityReasons: [GRADER_JUNK_SENTENCE],
        nextFollowUpAt: null,
        followUpReason: null,
        updatedAt: now,
      })
      // The candidate test again, inside the write: a row a person rescued
      // between the read and here is not overwritten.
      .where(and(inArray(p.id, ids), graderJunkCandidateWhere()))
      .returning({ id: p.id })
    setAside += rows.length
    if (rows.length === 0) continue
    // Their follow-up mail is resolved — never sent. Stamped here so the
    // nurture cron's daily batch is not spent skipping them one by one.
    await db
      .update(schema.practiceGrade)
      .set({
        nurtureReportAt: sql`coalesce(${schema.practiceGrade.nurtureReportAt}, ${now})`,
        nurtureRegradeAt: sql`coalesce(${schema.practiceGrade.nurtureRegradeAt}, ${now})`,
      })
      .where(
        inArray(
          schema.practiceGrade.prospectId,
          rows.map((r) => r.id),
        ),
      )
  }
  return { scanned: candidates.length, setAside }
}
