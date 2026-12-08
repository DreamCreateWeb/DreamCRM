import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * THE JUNK SWEEP — sets aside the grader submissions already on the call
 * list. Results-level: which rows it writes, what it writes on them, and
 * that a second pass does nothing. (The candidate predicate itself is
 * rendered for real in grader-junk-sql.test.ts.)
 */

const state: {
  selectQueue: unknown[][]
  returningQueue: unknown[][]
  updates: Array<{ table: string; set: Record<string, unknown> }>
} = { selectQueue: [], returningQueue: [], updates: [] }

vi.mock('@/lib/db', async () => {
  const schema = await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')
  const selectChain = () => {
    const obj: any = {}
    obj.from = () => obj
    obj.where = () => obj
    obj.orderBy = () => obj
    obj.limit = () => obj
    obj.then = (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) =>
      Promise.resolve(state.selectQueue.shift() ?? []).then(onF, onR)
    return obj
  }
  const tableName = (t: unknown) => (t === schema.prospect ? 'prospect' : t === schema.practiceGrade ? 'practice_grade' : 'other')
  return {
    schema,
    db: {
      select: () => selectChain(),
      selectDistinct: () => selectChain(),
      update: (t: unknown) => ({
        set: (set: Record<string, unknown>) => {
          state.updates.push({ table: tableName(t), set })
          const where: any = {}
          where.returning = async () => state.returningQueue.shift() ?? []
          where.then = (onF: (v: unknown) => unknown) => Promise.resolve(undefined).then(onF)
          return { where: () => where }
        },
      }),
    },
  }
})

import { JUNK_SWEEP_SCAN_CAP, prospectsAGradeRunFound, sweepGraderJunk } from '@/lib/services/grader-junk-sweep'
import { GRADER_JUNK_REASON, GRADER_JUNK_SENTENCE } from '@/lib/grader-junk'

const NOW = new Date('2026-12-08T15:00:00Z')

function candidate(id: string, name: string, city: string | null, st: string | null) {
  return { id, name, city, state: st, emailSource: 'grader', intentSignal: 'grader_run', googlePlaceId: null, npiNumber: null }
}

beforeEach(() => {
  state.selectQueue = []
  state.returningQueue = []
  state.updates = []
})

describe('sweepGraderJunk', () => {
  it('sets aside the junk and leaves a real hand-raiser alone', async () => {
    state.selectQueue.push([
      candidate('junk_1', 'g4Xwv1Nwlu', 'mTiimv4E66', 'AF'),
      candidate('real_1', 'Smile Bright Dental', 'Austin', 'TX'),
      candidate('junk_2', 'Qz7pLm2Xra', 'kP9sVb3TnE', 'J8'),
    ])
    state.returningQueue.push([{ id: 'junk_1' }, { id: 'junk_2' }])
    const result = await sweepGraderJunk({ now: NOW })
    expect(result).toEqual({ scanned: 3, setAside: 2 })

    const [prospectWrite, gradeWrite] = state.updates
    expect(prospectWrite.table).toBe('prospect')
    expect(prospectWrite.set).toMatchObject({
      status: 'disqualified',
      suppressedReason: GRADER_JUNK_REASON,
      suppressedAt: NOW,
      dormantFromStatus: null,
      qualityScore: 0,
      qualityBand: 'parked',
      qualityReasons: [GRADER_JUNK_SENTENCE],
      nextFollowUpAt: null,
      followUpReason: null,
    })
    // Their follow-up mail is resolved in the same pass.
    expect(gradeWrite.table).toBe('practice_grade')
    expect(Object.keys(gradeWrite.set).sort()).toEqual(['nurtureRegradeAt', 'nurtureReportAt'])
    expect(state.updates).toHaveLength(2)
  })

  it('writes nothing when nothing is junk — a second pass is a no-op', async () => {
    state.selectQueue.push([candidate('real_1', 'Smile Bright Dental', 'Austin', 'TX')])
    expect(await sweepGraderJunk({ now: NOW })).toEqual({ scanned: 1, setAside: 0 })
    state.selectQueue.push([])
    expect(await sweepGraderJunk({ now: NOW })).toEqual({ scanned: 0, setAside: 0 })
    expect(state.updates).toHaveLength(0)
  })

  it('counts only what the write really touched, and stamps no grade when a person rescued the rows in between', async () => {
    state.selectQueue.push([candidate('junk_1', 'g4Xwv1Nwlu', 'mTiimv4E66', 'AF')])
    state.returningQueue.push([]) // the candidate test inside the UPDATE no longer holds
    expect(await sweepGraderJunk({ now: NOW })).toEqual({ scanned: 1, setAside: 0 })
    expect(state.updates.map((u) => u.table)).toEqual(['prospect'])
  })

  it('works a backlog in chunks, one prospect write and one grade write per chunk', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => candidate('junk_' + i, 'g4Xwv1Nwlu', 'mTiimv4E66', 'AF'))
    state.selectQueue.push(many)
    state.returningQueue.push(
      many.slice(0, 500).map((r) => ({ id: r.id })),
      many.slice(500, 1000).map((r) => ({ id: r.id })),
      many.slice(1000).map((r) => ({ id: r.id })),
    )
    expect(await sweepGraderJunk({ now: NOW })).toEqual({ scanned: 1200, setAside: 1200 })
    expect(state.updates.map((u) => u.table)).toEqual([
      'prospect', 'practice_grade', 'prospect', 'practice_grade', 'prospect', 'practice_grade',
    ])
    expect(JUNK_SWEEP_SCAN_CAP).toBeGreaterThanOrEqual(1200)
  })
})

describe('prospectsAGradeRunFound', () => {
  it('asks nothing for an empty list', async () => {
    state.selectQueue.push([{ prospectId: 'never_read' }])
    expect((await prospectsAGradeRunFound([])).size).toBe(0)
    expect(state.selectQueue).toHaveLength(1)
  })

  it('returns the prospects a grade run matched to a listing', async () => {
    state.selectQueue.push([{ prospectId: 'typo_1' }, { prospectId: null }])
    expect(Array.from(await prospectsAGradeRunFound(['junk_1', 'typo_1']))).toEqual(['typo_1'])
  })
})
