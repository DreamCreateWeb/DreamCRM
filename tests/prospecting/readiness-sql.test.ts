import { describe, it, expect, vi } from 'vitest'
import { PgDialect, QueryBuilder } from 'drizzle-orm/pg-core'

/**
 * "HAS GOOGLE EVER ANSWERED?" AND THE READINESS COUNTS, RENDERED FOR REAL
 * (the tests/journey/autonomy-sql.test.ts pattern).
 *
 * The listing predicates read a key out of a jsonb column; a NULL there
 * (no signal on file) has to count as OPEN, which a bare NOT IN would
 * silently drop. Every count on the empty dial surfaces is one of these
 * predicates inside `count(*) filter (where …)`.
 */

vi.mock('@/lib/db', async () => {
  const schema = await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')
  const qb = new QueryBuilder()
  return { schema, db: { select: (fields: never) => qb.select(fields) } }
})
vi.mock('@/lib/google-places', () => ({ placesConfigured: () => true }))
vi.mock('@/lib/services/prospecting', () => ({
  getProspectingConfig: vi.fn(),
  getProspectingCounter: vi.fn(),
  counterMonth: vi.fn(),
}))

import {
  LISTING_RETRY_HOURS,
  SETTLED_LISTING_STATUSES,
  listingOpenWhere,
  listingRetryCutoff,
  listingRetryHeldWhere,
  listingSettled,
  listingSettledWhere,
  needsFirstLookWhere,
  placesFailureDetail,
  withListingAttempt,
} from '@/lib/services/prospect-listing-check'
import { readinessStageWhere } from '@/lib/services/prospect-readiness'
import { CALLER_POOL_STATUSES } from '@/lib/services/prospect-callers'

const dialect = new PgDialect()
const render = (q: unknown) => dialect.sqlToQuery(q as never)
const STATUS = `"prospect"."verification"->'places'->>'status'`

describe('the listing predicates', () => {
  it('settled = Google answered: matched, no_match or not_found', () => {
    const { sql: text, params } = render(listingSettledWhere())
    expect(text).toBe(`${STATUS} in ($1, $2, $3)`)
    expect(params).toEqual([...SETTLED_LISTING_STATUSES])
    expect([...SETTLED_LISTING_STATUSES]).toEqual(['matched', 'no_match', 'not_found'])
  })

  it('open counts a row with NO signal on file — the NULL a bare NOT IN would drop', () => {
    const { sql: text, params } = render(listingOpenWhere())
    expect(text).toBe(`(${STATUS} is null or not ${STATUS} in ($1, $2, $3))`)
    expect(params).toEqual([...SETTLED_LISTING_STATUSES])
  })

  it('needs a first look = enriched, and never verified or verified without an answer', () => {
    const { sql: text } = render(needsFirstLookWhere())
    expect(text).toBe(
      `("prospect"."enriched_at" is not null and ("prospect"."verified_at" is null or (${STATUS} is null or not ${STATUS} in ($1, $2, $3))))`,
    )
  })

  it('the pure twin reads the same answer off a row in hand — the signal the verify pass would carry forward', () => {
    const signal = (status: string) => ({ status, detail: 'x', checkedAt: '2026-11-01T00:00:00.000Z', source: 'places' })
    for (const status of SETTLED_LISTING_STATUSES) expect(listingSettled({ places: signal(status) })).toBe(true)
    expect(listingSettled({ places: signal('unchecked') })).toBe(false)
    expect(listingSettled({ npi: signal('active') })).toBe(false)
    expect(listingSettled({})).toBe(false)
    expect(listingSettled(null)).toBe(false)
    expect(listingSettled('nonsense')).toBe(false)
    // A signal too broken to carry forward is not an answer on file.
    expect(listingSettled({ places: { status: 'matched' } })).toBe(false)
  })
})

describe('the retry hold — "asked, and Google failed to answer"', () => {
  const NOW = new Date('2026-12-08T15:00:00.000Z')
  const CHECKED = `"prospect"."verification"->'places'->>'checkedAt'`

  it('holds a row whose listing is still open and whose last attempt is inside the window — compared as ISO text, never cast', () => {
    const cutoff = listingRetryCutoff(NOW)
    expect(cutoff).toEqual(new Date('2026-12-07T15:00:00.000Z'))
    expect(LISTING_RETRY_HOURS).toBe(24)
    const { sql: text, params } = render(listingRetryHeldWhere(cutoff))
    expect(text).toBe(`((${STATUS} is null or not ${STATUS} in ($1, $2, $3)) and ${CHECKED} is not null and ${CHECKED} >= $4)`)
    expect(params).toEqual([...SETTLED_LISTING_STATUSES, '2026-12-07T15:00:00.000Z'])
    expect(text).not.toContain('::')
  })

  it('the attempt a failed request leaves is a marker, not a verdict — and every other signal is carried', () => {
    const before = { npi: { status: 'active', detail: 'Active', checkedAt: '2026-10-01T00:00:00.000Z', source: 'nppes' }, fit: { dso: { status: 'none' } } }
    const after = withListingAttempt(before, 'unavailable', NOW)
    expect(after).toEqual({
      ...before,
      places: { status: 'unchecked', detail: 'Google Places was unreachable', checkedAt: '2026-12-08T15:00:00.000Z', source: 'places' },
    })
    // Still an open question — which is what keeps it owed a first look.
    expect(listingSettled(after)).toBe(false)
    // The time it writes is the shape the hold compares against.
    expect((after.places as { checkedAt: string }).checkedAt >= listingRetryCutoff(NOW).toISOString()).toBe(true)
    // A row with nothing on file, or junk in the column, still gets a clean marker.
    for (const junk of [null, undefined, 'nonsense', 7, ['x']]) {
      expect(Object.keys(withListingAttempt(junk, 'unavailable', NOW))).toEqual(['places'])
    }
  })

  it('says why in the words the drawer already uses', () => {
    expect(placesFailureDetail('auth')).toBe('Google refused the Places key')
    expect(placesFailureDetail('not_configured')).toBe('Google Places is not configured')
    expect(placesFailureDetail('unavailable')).toBe('Google Places was unreachable')
  })
})

describe('the readiness stages', () => {
  it('not looked up = discovered or mid-enrichment', () => {
    const { sql: text, params } = render(readinessStageWhere('notLookedUp', 70))
    expect(text).toBe('"prospect"."status" in ($1, $2)')
    expect(params).toEqual(['discovered', 'enriching'])
  })

  it('waiting on Google = in the pool statuses (resting included) and still owed a first look', () => {
    const { sql: text, params } = render(readinessStageWhere('waitingOnGoogle', 70))
    expect(text).toContain('"prospect"."status" in ($1, $2, $3, $4, $5)')
    expect(params.slice(0, 5)).toEqual([...CALLER_POOL_STATUSES])
    expect([...CALLER_POOL_STATUSES]).toEqual(['enriched', 'queued', 'contacted', 'call_list', 'dormant'])
    expect(text).toContain('"prospect"."enriched_at" is not null')
    expect(text).toContain(`${STATUS} is null`)
  })

  it('under the bar = really checked, scored above zero, below the floor, and not parked', () => {
    const { sql: text, params } = render(readinessStageWhere('belowFloor', 70))
    expect(text).toContain('not ("prospect"."enriched_at" is not null and')
    expect(text).toContain('"prospect"."quality_score" > $')
    // A score with no band on file still counts (a bare <> reads NULL).
    expect(text).toMatch(/\("prospect"\."quality_band" is null or "prospect"\."quality_band" <> \$\d+\)/)
    expect(text).toContain('"prospect"."quality_score" < $')
    expect(params).toContain(70)
    expect(params).toContain('parked')
  })

  it('parked = really checked and set down; the two checked stages never overlap', () => {
    const { sql: text, params } = render(readinessStageWhere('parked', 70))
    expect(text).toContain('not ("prospect"."enriched_at" is not null and')
    expect(text).toMatch(/\("prospect"\."quality_band" = \$\d+ or "prospect"\."quality_score" = \$\d+\)/)
    expect(params).toContain('parked')
    expect(params).toContain(0)
  })

  it('held = a caller holds it', () => {
    expect(render(readinessStageWhere('heldByCallers', 70)).sql).toBe('"prospect"."assigned_caller_id" is not null')
  })

  it('set aside = a verdict took it out: disqualified, suppressed or not interested', () => {
    const { sql: text, params } = render(readinessStageWhere('setAside', 70))
    expect(text).toBe('"prospect"."status" in ($1, $2, $3)')
    expect(params).toEqual(['disqualified', 'suppressed', 'not_interested'])
  })

  it('above the bar = unheld, in the pool statuses (resting included), at or over the floor', () => {
    const { sql: text, params } = render(readinessStageWhere('aboveBar', 70))
    expect(text).toBe('("prospect"."assigned_caller_id" is null and "prospect"."status" in ($1, $2, $3, $4, $5) and "prospect"."quality_score" >= $6)')
    expect(params).toEqual([...CALLER_POOL_STATUSES, 70])
  })
})
