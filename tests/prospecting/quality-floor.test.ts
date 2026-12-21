import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * THE QUALITY FLOOR (P-01) — which queues honour it, which bypass it, and
 * the one rule nobody bypasses: a number marked invalid / disconnected /
 * wrong is never a dial target. Asserted at the predicate level: the floor
 * is `quality_score >= floor` (so unverified NULLs never pass) and the
 * phone guard is `phone_status NOT IN (bad)`.
 */

const state = { selectQueue: [] as unknown[][] }

vi.mock('@/lib/db', () => {
  const selectChain = () => {
    const obj: any = {}
    obj.from = () => obj
    obj.where = () => obj
    obj.orderBy = () => obj
    obj.limit = () => obj
    obj.offset = () => obj
    obj.groupBy = () => obj
    obj.then = (onF: (v: unknown) => unknown, onR?: (e: unknown) => unknown) =>
      Promise.resolve(state.selectQueue.shift() ?? []).then(onF, onR)
    return obj
  }
  const table = (name: string) => new Proxy({}, { get: (_t, k) => `${name}.${String(k)}` })
  return {
    db: { select: () => selectChain(), selectDistinctOn: () => selectChain(), selectDistinct: () => selectChain() },
    schema: {
      prospect: table('prospect'),
      prospectCallLog: table('prospect_call_log'),
      outreachEvent: table('outreach_event'),
      prospectingConfig: table('prospecting_config'),
      // The verified pool (Call Mode's fourth bucket) is the cold callers'
      // pool predicate, which looks at booked demos.
      prospectMeeting: table('prospect_meeting'),
      prospectCaller: table('prospect_caller'),
      // The call list's junk read asks whether a grade run found a listing.
      practiceGrade: table('practice_grade'),
    },
  }
})

const spies = vi.hoisted(() => ({
  gte: vi.fn(() => ({ gte: true })),
  gt: vi.fn(() => ({ gt: true })),
  ne: vi.fn(() => ({ ne: true })),
  inArray: vi.fn(() => ({ inArray: true })),
  notInArray: vi.fn(() => ({ notInArray: true })),
}))
vi.mock('drizzle-orm', () => {
  const stub = () => vi.fn(() => ({}))
  return {
    and: stub(), asc: stub(), desc: stub(), eq: stub(), exists: stub(), ilike: stub(),
    isNotNull: stub(), isNull: stub(), or: stub(),
    lt: stub(), lte: stub(), not: stub(), notExists: stub(),
    gte: spies.gte,
    gt: spies.gt,
    ne: spies.ne,
    inArray: spies.inArray,
    notInArray: spies.notInArray,
    sql: Object.assign(vi.fn(() => ({})), { raw: vi.fn() }),
  }
})

import {
  getPhoneQueue,
  getCallQueue,
  getCallList,
  getQualityCounts,
  getDueFollowUps,
  listProspects,
  servableAboveFloor,
} from '@/lib/services/prospecting'
import { BAD_PHONE_STATUSES } from '@/lib/db/schema/prospecting'
import { HAND_RAISER_SIGNALS, splitAtFloor } from '@/lib/types/prospecting'

const BAD = ['invalid', 'disconnected', 'wrong_number']
const SERVABLE = ['enriched', 'queued', 'contacted', 'engaged', 'call_list']

beforeEach(() => {
  state.selectQueue = []
  spies.gte.mockClear()
  spies.gt.mockClear()
  spies.ne.mockClear()
  spies.inArray.mockClear()
  spies.notInArray.mockClear()
})

/** The floor predicate's three legs, as the spies saw them. */
function floorLegs() {
  return {
    gte: spies.gte.mock.calls,
    gt: spies.gt.mock.calls,
    ne: spies.ne.mock.calls,
  }
}

describe('the predicates', () => {
  it('BAD_PHONE_STATUSES is the one list every guard reads', () => {
    expect([...BAD_PHONE_STATUSES]).toEqual(BAD)
  })

  it('THE ONE FLOOR PREDICATE: ≥ the floor AND never a parked band AND never a hard zero — a floor of 0 serves no parked row', () => {
    servableAboveFloor(0)
    expect(floorLegs()).toEqual({
      gte: [['prospect.qualityScore', 0]],
      gt: [['prospect.qualityScore', 0]],
      ne: [['prospect.qualityBand', 'parked']],
    })
  })

  it('the phone-first queue serves only at/above the floor with a good number', async () => {
    await getPhoneQueue(100, { floor: 60 })
    expect(spies.gte).toHaveBeenCalledWith('prospect.qualityScore', 60)
    expect(spies.gt).toHaveBeenCalledWith('prospect.qualityScore', 0)
    expect(spies.ne).toHaveBeenCalledWith('prospect.qualityBand', 'parked')
    expect(spies.notInArray).toHaveBeenCalledWith('prospect.phoneStatus', BAD)
  })

  it('Call Mode: hand-raisers and follow-ups bypass the floor; phone-first AND the verified pool honour it — every bucket refuses a bad number', async () => {
    await getCallQueue({ floor: 70 })
    // Two floored buckets: phone-first (the one floor predicate) and the
    // verified pool (the cold callers' pool predicate — the same floor).
    expect(spies.gte.mock.calls).toEqual([
      ['prospect.qualityScore', 70],
      ['prospect.qualityScore', 70],
    ])
    // The hard-zero leg once (phone-first); the pool's other `gt` is its
    // "no demo still ahead" clock, not a score.
    expect(spies.gt.mock.calls.filter((c) => (c as unknown[])[0] === 'prospect.qualityScore')).toEqual([['prospect.qualityScore', 0]])
    expect(spies.ne).toHaveBeenCalledTimes(1)
    // Four phone guards — one per bucket — and the pool's "never a hand-raiser".
    const phoneGuards = spies.notInArray.mock.calls.filter((c) => (c as unknown[])[0] === 'prospect.phoneStatus')
    expect(phoneGuards).toHaveLength(4)
    for (const c of phoneGuards) expect(c).toEqual(['prospect.phoneStatus', BAD])
    expect(spies.notInArray).toHaveBeenCalledWith('prospect.intentSignal', [...HAND_RAISER_SIGNALS])
    expect(spies.notInArray).toHaveBeenCalledTimes(5)
  })

  it('Call Mode’s verified pool is exactly the pool a cold caller’s fill claims from — unassigned, assignable or resting, no follow-up promised', async () => {
    await getCallQueue({ floor: 70 })
    expect(spies.inArray).toHaveBeenCalledWith('prospect.status', ['enriched', 'queued', 'contacted', 'call_list', 'dormant'])
    const source = (await import('node:fs')).readFileSync('lib/services/prospecting.ts', 'utf8')
    expect(source).toContain(".where(callerPoolWhere(floor, [], now))")
    expect(source).toContain("'verified',")
  })

  it('the briefing’s due follow-ups never include a bad number — and never apply the floor', async () => {
    await getDueFollowUps({ now: new Date('2026-11-10T12:00:00Z') })
    expect(spies.notInArray).toHaveBeenCalledWith('prospect.phoneStatus', BAD)
    expect(spies.gte).not.toHaveBeenCalled()
  })

  it('a quality chip lists exactly the pool it counts: the band filter restricts to the servable statuses', async () => {
    state.selectQueue.push([{ total: 0 }])
    state.selectQueue.push([])
    await listProspects({ qualityBand: 'parked' })
    expect(spies.inArray).toHaveBeenCalledWith('prospect.status', SERVABLE)
    spies.inArray.mockClear()
    state.selectQueue.push([{ total: 0 }])
    state.selectQueue.push([])
    await listProspects({ status: 'disqualified' })
    expect(spies.inArray).not.toHaveBeenCalledWith('prospect.status', SERVABLE)
  })

  it('with an explicit status the band filters WITHIN that status — "converted + best" is never an always-empty page (C18)', async () => {
    state.selectQueue.push([{ total: 0 }])
    state.selectQueue.push([])
    await listProspects({ status: 'converted', qualityBand: 'best' })
    expect(spies.inArray).not.toHaveBeenCalledWith('prospect.status', SERVABLE)
    for (const status of ['disqualified', 'not_interested', 'suppressed', 'discovered', 'enriching'] as const) {
      spies.inArray.mockClear()
      state.selectQueue.push([{ total: 0 }])
      state.selectQueue.push([])
      await listProspects({ status, qualityBand: 'parked' })
      expect(spies.inArray).not.toHaveBeenCalledWith('prospect.status', SERVABLE)
    }
  })

  it('the call list (hand-raisers) never applies the floor — the card refuses the dial instead', async () => {
    await getCallList()
    expect(spies.gte).not.toHaveBeenCalled()
  })

  it('the call list never shows a junk grader row — and keeps the one whose grade run found a listing', async () => {
    const grader = (id: string, name: string, city: string | null, st: string | null) => ({
      id, name, city, state: st, emailSource: 'grader', intentSignal: 'grader_run', googlePlaceId: null, npiNumber: null,
      assignedCallerId: null, talkingPoints: [], qualityReasons: [],
    })
    state.selectQueue.push([
      grader('junk_1', 'g4Xwv1Nwlu', 'mTiimv4E66', 'AF'),
      grader('real_1', 'Smile Bright Dental', 'Austin', 'TX'),
      grader('junk_2', 'Qz7pLm2Xra', 'kP9sVb3TnE', 'J8'),
      // Junk by shape (the state is not a state) — but Google found this practice.
      grader('typo_1', 'Pine Street Dental', 'Conway', 'ZZ'),
      { ...grader('reply_1', 'g4Xwv1Nwlu', 'mTiimv4E66', 'AF'), emailSource: 'crawl', intentSignal: 'reply' },
    ])
    state.selectQueue.push([{ prospectId: 'typo_1' }]) // the grade runs that found a listing
    state.selectQueue.push([]) // latest call outcomes
    const list = await getCallList()
    expect(list.map((r) => r.id)).toEqual(['real_1', 'typo_1', 'reply_1'])
    // The listing read was asked about the junk-shaped rows only.
    expect(spies.inArray).toHaveBeenCalledWith('practice_grade.prospectId', ['junk_1', 'junk_2', 'typo_1'])
  })

  it('a clean call list costs no extra read', async () => {
    state.selectQueue.push([{ id: 'real_1', name: 'Smile Bright Dental', city: 'Austin', state: 'TX', emailSource: 'grader', intentSignal: 'grader_run', googlePlaceId: null, npiNumber: null, assignedCallerId: null }])
    state.selectQueue.push([{ prospectId: 'real_1', outcome: 'no_answer' }]) // latest call outcomes — the very next read
    const list = await getCallList()
    expect(list).toHaveLength(1)
    expect(list[0].lastCallOutcome).toBe('no_answer')
  })

  it('the floor comes from config when the caller passes none', async () => {
    state.selectQueue.push([{ config: { qualityFloor: 75 } }]) // getProspectingConfig
    await getPhoneQueue(100)
    expect(spies.gte).toHaveBeenCalledWith('prospect.qualityScore', 75)
  })
})

describe('getQualityCounts', () => {
  it('reads the bands, the never-verified backlog, the dialable best, and buckets the histogram by 5 — SERVABLE rows only (C6)', async () => {
    state.selectQueue.push([{ band: 'best', n: 3 }, { band: 'parked', n: 2 }])
    state.selectQueue.push([{ n: 7 }])
    state.selectQueue.push([{ n: 2 }])
    state.selectQueue.push([{ score: 82, n: 2 }, { score: 95, n: 1 }, { score: 0, n: 2 }, { score: 100, n: 1 }])
    const q = await getQualityCounts()
    expect(q).toMatchObject({ best: 3, good: 0, weak: 0, parked: 2, unverified: 7, bestInQueue: 2 })
    expect(q.scoreBuckets).toHaveLength(21)
    expect(q.scoreBuckets[16]).toBe(2) // 80–84
    expect(q.scoreBuckets[19]).toBe(1) // 95–99
    // The histogram carries the floor predicate's other two legs, so the
    // slider's "N at or above" is what servableAboveFloor(N) serves: never a
    // parked-band row (a no_match 37), never a hard zero.
    expect(spies.gt).toHaveBeenCalledWith('prospect.qualityScore', 0)
    expect(spies.ne).toHaveBeenCalledWith('prospect.qualityBand', 'parked')
    expect(q.scoreBuckets[0]).toBe(0)
    expect(q.scoreBuckets[20]).toBe(1) // 100
    // At floor 0 and floor 20 the split says exactly what is served: 4, not 6.
    expect(splitAtFloor(q.scoreBuckets, 0)).toEqual({ above: 4, below: 0 })
    expect(splitAtFloor(q.scoreBuckets, 20)).toEqual({ above: 4, below: 0 })
    expect(splitAtFloor(q.scoreBuckets, 90)).toEqual({ above: 2, below: 2 })
  })
})
