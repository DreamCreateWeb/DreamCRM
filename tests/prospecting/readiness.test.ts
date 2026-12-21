import { describe, it, expect } from 'vitest'
import {
  PROSPECTING_SETTINGS_HREF,
  VERIFY_WAIT_WORDS,
  callerFillNothingLine,
  placesBudgetSpent,
  readinessStory,
  type CallReadiness,
} from '@/lib/prospect-readiness'

/**
 * CALL READINESS — the words.
 *
 * "Nobody to call right now" with a thousand practices in the engine is the
 * bug this file exists for: every empty dial surface now says where those
 * practices are and names the ONE thing standing between them and a queue.
 */

function readiness(over: Partial<CallReadiness> = {}): CallReadiness {
  return {
    floor: 70,
    ready: 0,
    heldByCallers: 0,
    notLookedUp: 0,
    waitingOnGoogle: 0,
    belowFloor: 0,
    parked: 0,
    onHold: 0,
    setAside: 0,
    places: { configured: true, used: 0, budget: 2000 },
    engineOff: false,
    ...over,
  }
}

describe('readinessStory — where the practices are', () => {
  it('says each stage in plain words, only the ones that hold anybody', () => {
    const story = readinessStory(readiness({ notLookedUp: 1042, waitingOnGoogle: 310, belowFloor: 12, parked: 3, heldByCallers: 40 }))
    expect(story.counts).toEqual([
      '1,042 practices not looked up yet',
      '310 waiting on their Google check',
      '12 checked and scored under your quality bar of 70',
      '3 parked — a dead number, a closed listing or a website that is gone',
      '40 already in a caller’s queue',
    ])
    expect(readinessStory(readiness({ notLookedUp: 1 })).counts).toEqual(['1 practice not looked up yet'])
    expect(readinessStory(readiness()).counts).toEqual([])
  })

  it('accounts for EVERY practice — what clears the bar but is on hold, and what a verdict set aside (2026-12-21)', () => {
    const story = readinessStory(readiness({ waitingOnGoogle: 6, belowFloor: 10, onHold: 1, setAside: 1240 }))
    expect(story.counts).toEqual([
      '6 waiting on their Google check',
      '10 checked and scored under your quality bar of 70',
      '1 above your bar but not up for a cold call right now — yours to follow up, on a short break after a caller let them go, or with no number to dial',
      '1,240 set aside — chains, closed practices, or practices that said no',
    ])
    // Neither is a cause: nothing the engine is waiting on, nothing a setting moves.
    expect(readinessStory(readiness({ onHold: 3, setAside: 9 })).because).toBeNull()
  })
})

describe('readinessStory — the one cause, in the order it blocks', () => {
  it('the engine switched off comes first — nothing else matters while it is', () => {
    const story = readinessStory(
      readiness({ notLookedUp: 1042, engineOff: true, places: { configured: false, used: 2000, budget: 2000 } }),
    )
    expect(story.cause).toBe('engine_off')
    expect(story.because).toContain('switched off')
    expect(story.settings).toBe(true)
  })

  it('then a server with no Google key — not something Settings can fix, so no Settings door', () => {
    const story = readinessStory(readiness({ waitingOnGoogle: 50, places: { configured: false, used: 0, budget: 2000 } }))
    expect(story.cause).toBe('not_configured')
    expect(story.settings).toBe(false)
  })

  it('then the month’s lookups spent — with the real numbers and the lever', () => {
    const story = readinessStory(readiness({ waitingOnGoogle: 900, places: { configured: true, used: 2000, budget: 2000 } }))
    expect(story.cause).toBe('budget')
    expect(story.because).toContain('2,000 of 2,000')
    expect(story.because).toContain('raise the limit in Settings')
    expect(story.settings).toBe(true)
    expect(placesBudgetSpent(readiness({ places: { configured: true, used: 2000, budget: 2000 } }))).toBe(true)
    expect(placesBudgetSpent(readiness({ places: { configured: true, used: 1999, budget: 2000 } }))).toBe(false)
    expect(placesBudgetSpent(readiness({ places: { configured: false, used: 2000, budget: 2000 } }))).toBe(false)
  })

  it('then nothing is wrong — the engine is simply still working through them', () => {
    const story = readinessStory(readiness({ notLookedUp: 400, waitingOnGoogle: 100 }))
    expect(story.cause).toBe('working')
    expect(story.because).toContain('every half hour')
    expect(story.settings).toBe(false)
  })

  it('and only when nobody is waiting: everything checked is under the bar', () => {
    const story = readinessStory(readiness({ belowFloor: 600 }))
    expect(story.cause).toBe('floor')
    expect(story.because).toContain('under your quality bar of 70')
    expect(story.settings).toBe(true)
    // Somebody still waiting → the bar is not the story yet.
    expect(readinessStory(readiness({ belowFloor: 600, notLookedUp: 5 })).cause).toBe('working')
  })

  it('an engine switched off with nobody waiting is not the cause of an empty queue', () => {
    expect(readinessStory(readiness({ engineOff: true })).cause).toBeNull()
    expect(readinessStory(readiness({ engineOff: true, belowFloor: 9 })).cause).toBe('floor')
  })

  it('an empty engine has no story — the page says its own first-run words', () => {
    expect(readinessStory(readiness())).toEqual({ counts: [], cause: null, because: null, settings: false })
    expect(readinessStory(readiness({ parked: 4, heldByCallers: 2 })).because).toBeNull()
  })

  it('never promises a date and never says the forbidden waiting words', () => {
    const all = [
      readinessStory(readiness({ notLookedUp: 9, engineOff: true })),
      readinessStory(readiness({ notLookedUp: 9, places: { configured: false, used: 0, budget: 1 } })),
      readinessStory(readiness({ notLookedUp: 9, places: { configured: true, used: 5, budget: 5 } })),
      readinessStory(readiness({ notLookedUp: 9 })),
      readinessStory(readiness({ belowFloor: 9 })),
    ]
    for (const s of all) {
      expect(s.because).not.toMatch(/coming (soon|next|later)|arriving soon|on the way|in the works/i)
    }
  })

  it('points at the one settings page', () => {
    expect(PROSPECTING_SETTINGS_HREF).toBe('/platform/prospecting/settings')
  })
})

describe('what a cold caller reads', () => {
  it('how many are still being checked — and never the owner’s budget, switch or bar', () => {
    const waiting = callerFillNothingLine(312)
    expect(waiting).toBe('Nothing ready to add yet — 312 practices still being checked. They land in your queue as they clear.')
    expect(callerFillNothingLine(1)).toContain('1 practice still being checked')
    const dry = callerFillNothingLine(0)
    expect(dry).toBe('Nothing left to add right now — ask Dream Create to top up the list.')
    for (const line of [waiting, dry]) expect(line).not.toMatch(/budget|Google|switch|quality|floor|bar\b|settings/i)
  })
})

describe('the drawer’s words when Verify could not ask Google', () => {
  it('has a sentence for each wait reason, each saying nothing was changed', () => {
    for (const reason of ['places_budget', 'places_not_configured', 'places_unavailable']) {
      expect(VERIFY_WAIT_WORDS[reason]).toMatch(/[Nn]othing was changed/)
    }
    expect(VERIFY_WAIT_WORDS.something_else).toBeUndefined()
  })
})
