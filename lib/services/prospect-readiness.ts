import 'server-only'
import { and, gt, inArray, isNotNull, lt, ne, not, or, eq, sql, type SQL } from 'drizzle-orm'
import { db, schema } from '@/lib/db'
import { placesConfigured } from '@/lib/google-places'
import type { CallReadiness } from '@/lib/prospect-readiness'
import { counterMonth, getProspectingConfig, getProspectingCounter } from './prospecting'
import { ASSIGNABLE_STATUSES, callerPoolWhere, parseCallerStates } from './prospect-callers'
import { needsFirstLookWhere } from './prospect-listing-check'

/**
 * CALL READINESS — the counting (the words are lib/prospect-readiness.ts).
 *
 * One read of where the engine's practices are on the way to a dial queue,
 * for every surface that can come up empty. `ready` is counted with THE
 * pool predicate itself (`callerPoolWhere`) — the same one a cold caller's
 * fill and Call Mode's verified bucket select with — so the number on the
 * page is exactly the number a fill can claim, never an estimate of it.
 *
 * `states` narrows every count to a caller's territory (their own page
 * reads it that way); the owner's surfaces pass none.
 */

/** Rendered for real in tests/prospecting/readiness-sql.test.ts. */
export function readinessStageWhere(
  stage: 'notLookedUp' | 'waitingOnGoogle' | 'belowFloor' | 'parked' | 'heldByCallers',
  floor: number,
): SQL {
  const p = schema.prospect
  const inPool = inArray(p.status, [...ASSIGNABLE_STATUSES])
  const looked = not(needsFirstLookWhere())
  switch (stage) {
    case 'notLookedUp':
      return inArray(p.status, ['discovered', 'enriching']) as SQL
    case 'waitingOnGoogle':
      return and(inPool, needsFirstLookWhere()) as SQL
    case 'belowFloor':
      return and(inPool, looked, gt(p.qualityScore, 0), ne(p.qualityBand, 'parked'), lt(p.qualityScore, floor)) as SQL
    case 'parked':
      return and(inPool, looked, or(eq(p.qualityBand, 'parked'), eq(p.qualityScore, 0))) as SQL
    case 'heldByCallers':
      return isNotNull(p.assignedCallerId) as SQL
  }
}

export async function getCallReadiness(opts: { now?: Date; states?: unknown } = {}): Promise<CallReadiness> {
  const now = opts.now ?? new Date()
  const config = await getProspectingConfig()
  const floor = config.qualityFloor
  const states = parseCallerStates(opts.states)
  const p = schema.prospect
  const inStates = states.length > 0 ? inArray(p.state, states) : undefined
  // `ready` is its own plain count: the pool predicate carries a correlated
  // NOT EXISTS (a demo still ahead), which belongs in a WHERE.
  const [readyRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(p)
    .where(callerPoolWhere(floor, states, now))
  const count = (where: SQL) => sql<number>`count(*) filter (where ${where})::int`
  const [row] = await db
    .select({
      heldByCallers: count(readinessStageWhere('heldByCallers', floor)),
      notLookedUp: count(readinessStageWhere('notLookedUp', floor)),
      waitingOnGoogle: count(readinessStageWhere('waitingOnGoogle', floor)),
      belowFloor: count(readinessStageWhere('belowFloor', floor)),
      parked: count(readinessStageWhere('parked', floor)),
    })
    .from(p)
    .where(inStates)
  const used = await getProspectingCounter(counterMonth(now), 'places_lookup')
  return {
    floor,
    ready: readyRow?.n ?? 0,
    heldByCallers: row?.heldByCallers ?? 0,
    notLookedUp: row?.notLookedUp ?? 0,
    waitingOnGoogle: row?.waitingOnGoogle ?? 0,
    belowFloor: row?.belowFloor ?? 0,
    parked: row?.parked ?? 0,
    places: { configured: placesConfigured(), used, budget: config.budgets.placesPerMonth },
    engineOff: config.killSwitch,
  }
}
