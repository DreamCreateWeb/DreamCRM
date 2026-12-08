import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

/**
 * CALL READINESS — the counting, and the cold caller's "Fill my queue".
 *
 * `ready` must be the pool predicate's own count (what a fill can really
 * claim), a caller's read must be narrowed to THEIR states, and a fill that
 * added nothing must come back with how many are still being checked — the
 * old button could only say there was nothing.
 */

const state: { selectQueue: unknown[][]; wheres: unknown[] } = { selectQueue: [], wheres: [] }

vi.mock('@/lib/db', async () => {
  const schema = await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')
  const chain = () => {
    const obj: any = {}
    obj.from = () => obj
    obj.where = (w: unknown) => {
      state.wheres.push(w)
      return obj
    }
    obj.then = (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) =>
      Promise.resolve(state.selectQueue.shift() ?? []).then(onF, onR)
    return obj
  }
  return { schema, db: { select: () => chain() } }
})

const mocks = vi.hoisted(() => ({
  config: vi.fn(async () => ({ qualityFloor: 70, killSwitch: false, budgets: { placesPerMonth: 2000 } })),
  counter: vi.fn(async (_month?: string, _key?: string) => 150),
  placesConfigured: vi.fn(() => true),
  requireCaller: vi.fn(async (_opts?: unknown) => ({ caller: { id: 'pcal_1', status: 'active', dailyTarget: 20, states: ['AR'] } })),
  fill: vi.fn(async (_caller?: unknown) => ({ claimed: 0, ready: 0, target: 20 })),
}))

vi.mock('@/lib/google-places', () => ({ placesConfigured: mocks.placesConfigured }))
vi.mock('@/lib/services/prospecting', () => ({
  getProspectingConfig: mocks.config,
  getProspectingCounter: mocks.counter,
  counterMonth: () => '2026-12',
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/context', () => ({ requireCaller: mocks.requireCaller }))
vi.mock('@/lib/services/call-script', () => ({ getOrGenerateCallScript: vi.fn() }))
vi.mock('@/lib/services/prospect-callers', async () => {
  const actual = await vi.importActual<typeof import('@/lib/services/prospect-callers')>('@/lib/services/prospect-callers')
  return { ...actual, fillCallerQueue: mocks.fill }
})

import { getCallReadiness } from '@/lib/services/prospect-readiness'
import { fillMyQueueAction } from '@/app/(caller)/calls/actions'

const dialect = new PgDialect()
const render = (q: unknown) => dialect.sqlToQuery(q as never)
const NOW = new Date('2026-12-08T15:00:00Z')

/** The two reads `getCallReadiness` makes: the pool count, then the stages. */
function queueReads(ready: number, stages: Partial<Record<'heldByCallers' | 'notLookedUp' | 'waitingOnGoogle' | 'belowFloor' | 'parked', number>>) {
  state.selectQueue.push([{ n: ready }])
  state.selectQueue.push([{ heldByCallers: 0, notLookedUp: 0, waitingOnGoogle: 0, belowFloor: 0, parked: 0, ...stages }])
}

/** The top-level WHEREs only — the pool predicate also builds a subquery. */
function topLevelWheres() {
  return state.wheres.filter((w) => w === undefined || !render(w).sql.startsWith('("prospect_meeting"'))
}

beforeEach(() => {
  state.selectQueue = []
  state.wheres = []
  vi.clearAllMocks()
  mocks.config.mockResolvedValue({ qualityFloor: 70, killSwitch: false, budgets: { placesPerMonth: 2000 } })
  mocks.counter.mockResolvedValue(150)
  mocks.placesConfigured.mockReturnValue(true)
  mocks.fill.mockResolvedValue({ claimed: 0, ready: 0, target: 20 })
})

describe('getCallReadiness', () => {
  it('reads the pool count, the stages, the month’s lookups and the engine switch', async () => {
    queueReads(5, { heldByCallers: 3, notLookedUp: 1042, waitingOnGoogle: 310, belowFloor: 12, parked: 4 })
    expect(await getCallReadiness({ now: NOW })).toEqual({
      floor: 70,
      ready: 5,
      heldByCallers: 3,
      notLookedUp: 1042,
      waitingOnGoogle: 310,
      belowFloor: 12,
      parked: 4,
      places: { configured: true, used: 150, budget: 2000 },
      engineOff: false,
    })
    expect(mocks.counter).toHaveBeenCalledWith('2026-12', 'places_lookup')
  })

  it('`ready` is counted with the pool predicate itself — the floor, an unheld row, the pool statuses', async () => {
    queueReads(0, {})
    await getCallReadiness({ now: NOW })
    const [pool, stages] = topLevelWheres()
    const { sql: text, params } = render(pool)
    expect(text).toContain('"prospect"."assigned_caller_id" is null')
    expect(text).toContain('"prospect"."quality_score" >= $')
    expect(params).toContain(70)
    expect(text).not.toContain('"prospect"."state" in')
    // The owner's read is not narrowed to anybody's territory.
    expect(stages).toBeUndefined()
  })

  it('a caller’s read is narrowed to THEIR states — both the pool and every stage', async () => {
    queueReads(0, {})
    await getCallReadiness({ now: NOW, states: ['ar', 'TX', 'nonsense'] })
    const [pool, stages] = topLevelWheres()
    expect(render(pool).sql).toContain('"prospect"."state" in ($')
    expect(render(pool).params).toEqual(expect.arrayContaining(['AR', 'TX']))
    expect(render(stages)).toMatchObject({ sql: '"prospect"."state" in ($1, $2)', params: ['AR', 'TX'] })
  })

  it('says when the engine is off and when Google lookups are not set up', async () => {
    mocks.config.mockResolvedValue({ qualityFloor: 80, killSwitch: true, budgets: { placesPerMonth: 500 } })
    mocks.placesConfigured.mockReturnValue(false)
    queueReads(0, { notLookedUp: 9 })
    expect(await getCallReadiness({ now: NOW })).toMatchObject({
      floor: 80,
      engineOff: true,
      places: { configured: false, used: 150, budget: 500 },
    })
  })

  it('an empty table reads as zeros, never a crash', async () => {
    state.selectQueue.push([], [])
    expect(await getCallReadiness({ now: NOW })).toMatchObject({ ready: 0, heldByCallers: 0, notLookedUp: 0, waitingOnGoogle: 0, belowFloor: 0, parked: 0 })
  })
})

describe('fillMyQueueAction', () => {
  it('a fill that added nothing comes back with how many are still being checked — in the caller’s states', async () => {
    queueReads(0, { notLookedUp: 300, waitingOnGoogle: 12, belowFloor: 40 })
    const r = await fillMyQueueAction()
    expect(r).toEqual({ ok: true, claimed: 0, ready: 0, target: 20, stillBeingChecked: 312 })
    const [, stages] = topLevelWheres()
    expect(render(stages)).toMatchObject({ sql: '"prospect"."state" in ($1)', params: ['AR'] })
  })

  it('a fill that worked asks nothing more', async () => {
    mocks.fill.mockResolvedValue({ claimed: 7, ready: 7, target: 20 })
    expect(await fillMyQueueAction()).toEqual({ ok: true, claimed: 7, ready: 7, target: 20, stillBeingChecked: 0 })
    expect(state.wheres).toHaveLength(0)
  })

  it('a queue that was already full asks nothing more', async () => {
    mocks.fill.mockResolvedValue({ claimed: 0, ready: 20, target: 20 })
    expect(await fillMyQueueAction()).toEqual({ ok: true, claimed: 0, ready: 20, target: 20, stillBeingChecked: 0 })
    expect(state.wheres).toHaveLength(0)
  })
})
