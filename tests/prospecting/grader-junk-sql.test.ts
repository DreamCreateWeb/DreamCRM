import { describe, it, expect, vi } from 'vitest'
import { PgDialect, QueryBuilder } from 'drizzle-orm/pg-core'

/**
 * THE JUNK SWEEP'S CANDIDATE PREDICATE, RENDERED FOR REAL (the
 * tests/journey/autonomy-sql.test.ts pattern). The sweep writes
 * `status = 'disqualified'` on rows it selects with this — so the statement
 * is pinned as Postgres will read it: only grader-minted hand-raisers, only
 * the two statuses a junk row can rest in, only rows the engine never tied
 * to a registry number or a listing, and never one whose own grade run
 * found a Google listing.
 */

vi.mock('@/lib/db', async () => {
  const schema = await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')
  const qb = new QueryBuilder()
  return { schema, db: { select: (fields: never) => qb.select(fields) } }
})

import { graderJunkCandidateWhere } from '@/lib/services/grader-junk-sweep'

const dialect = new PgDialect()
const render = (q: unknown) => dialect.sqlToQuery(q as never)

describe('the junk sweep candidate predicate', () => {
  it('reads only grader-minted hand-raisers the engine never tied to anything real', () => {
    const { sql: text, params } = render(graderJunkCandidateWhere())
    expect(text).toContain('"prospect"."email_source" = $1')
    expect(text).toContain('"prospect"."intent_signal" = $2')
    expect(text).toContain('"prospect"."status" in ($3, $4)')
    expect(text).toContain('"prospect"."google_place_id" is null')
    expect(text).toContain('"prospect"."npi_number" is null')
    expect(params).toEqual(['grader', 'grader_run', 'call_list', 'dormant'])
  })

  it('spares a row whose own grade run found a Google listing — correlated on the prospect, not a constant', () => {
    const { sql: text } = render(graderJunkCandidateWhere())
    expect(text).toMatch(
      /not exists \(select 1 from "practice_grade" where \("practice_grade"\."prospect_id" = "prospect"\."id" and "practice_grade"\."place_id" is not null\)\)/,
    )
  })

  it('never reaches a row a person is working or one already set aside', () => {
    const { params } = render(graderJunkCandidateWhere())
    for (const status of ['enriched', 'queued', 'contacted', 'engaged', 'converted', 'disqualified', 'suppressed', 'not_interested']) {
      expect(params).not.toContain(status)
    }
  })
})
