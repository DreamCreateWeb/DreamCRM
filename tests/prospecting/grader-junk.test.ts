import { describe, it, expect } from 'vitest'
import {
  GRADER_JUNK_MESSAGES,
  caseHumps,
  classChanges,
  graderJunkReason,
  isJunkGraderProspect,
  isUsStateCode,
  looksLikeRandomToken,
} from '@/lib/grader-junk'

/**
 * GRADER JUNK — the one definition of "that is not a practice".
 *
 * The robots that found the public grader post random strings: ten
 * characters for the practice, ten for the city, two for the state. Two
 * hundred of those sat on the owner's "call first" list as hand-raisers.
 * This suite pins both directions: the strings the robots really sent are
 * refused, and no real practice, city or state is.
 */

/** What was on the list, verbatim from the owner's screenshot, plus the
 *  same generator's other shapes. */
const SEEN_ON_THE_LIST = [
  { practiceName: 'g4Xwv1Nwlu', city: 'mTiimv4E66', state: 'AF' },
  { practiceName: 'Qz7pLm2Xra', city: 'kP9sVb3TnE', state: 'J8' },
  { practiceName: 'aB3dE5fG7h', city: 'xYz12AbCdE', state: 'ZQ' },
]

const REAL_PRACTICES = [
  'Smile Bright Dental',
  'Smiles4Kids',
  'Smiles4Kids Pediatric Dentistry',
  'SmileDirectClub',
  'McDonald Family Dentistry',
  '32 Pearls',
  'A1 Dental',
  'Dental360',
  'iSmile Dental',
  '4Ever Smiles',
  'DeLaCruz Dental',
  'Dr. O’Brien & Associates, DDS',
  'ABC Dental',
  'smile',
  'DDS4KIDS',
  'Kids1st Dental',
]

const REAL_CITIES = [
  'Austin',
  'Little Rock',
  'McAllen',
  'DeKalb',
  'LaGrange',
  'Coeur d’Alene',
  'Winston-Salem',
  'O’Fallon',
  'St. Louis',
  'Truth or Consequences',
  'MCALLEN',
  'little rock',
]

describe('the state', () => {
  it('knows every state, DC and the territories, in any case', () => {
    for (const s of ['AR', 'tx', ' Ca ', 'DC', 'PR', 'GU', 'VI', 'AS', 'MP']) expect(isUsStateCode(s)).toBe(true)
  })

  it('refuses two characters that are not one', () => {
    for (const s of ['AF', 'J8', 'ZQ', 'XX', '12', '']) expect(isUsStateCode(s)).toBe(false)
    expect(isUsStateCode(null)).toBe(false)
  })
})

describe('the shape of a token', () => {
  it('counts class changes without charging a word for its capital', () => {
    expect(classChanges('Smile')).toBe(0)
    expect(classChanges('smile')).toBe(0)
    expect(classChanges('Smiles4Kids')).toBe(3)
    expect(classChanges('g4Xwv1Nwlu')).toBeGreaterThanOrEqual(4)
  })

  it('counts the humps in a name', () => {
    expect(caseHumps('DeKalb')).toBe(1)
    expect(caseHumps('McAllen')).toBe(1)
    expect(caseHumps('Austin')).toBe(0)
    expect(caseHumps('mTiimvEabc')).toBe(2)
  })

  it('calls keyboard noise what it is, and nothing shorter or tamer', () => {
    for (const t of ['g4Xwv1Nwlu', 'Qz7pLm2Xra', 'aB3dE5fG7h']) expect(looksLikeRandomToken(t)).toBe(true)
    // Too short, no digit, no inner capital, punctuation, or too few changes.
    for (const t of ['a1B2c', 'SmileDirectClub', 'dental360', 'Smiles4Kids', 'A1-Dental', 'iSmile', 'DDS4KIDS']) {
      expect(looksLikeRandomToken(t)).toBe(false)
    }
  })
})

describe('graderJunkReason', () => {
  it('refuses every submission that was on the list — and names the field a person could fix', () => {
    for (const s of SEEN_ON_THE_LIST) expect(graderJunkReason(s)).toBe('state')
    // Each half is enough on its own: a robot that learns a real state is still refused.
    for (const s of SEEN_ON_THE_LIST) {
      expect(graderJunkReason({ ...s, state: 'TX' })).toBe('city')
      expect(graderJunkReason({ ...s, state: 'TX', city: 'Austin' })).toBe('name')
      expect(graderJunkReason({ ...s, state: '', city: '' })).toBe('name')
    }
  })

  it('lets every real practice through, in every real city', () => {
    for (const practiceName of REAL_PRACTICES) {
      for (const city of REAL_CITIES) {
        expect(graderJunkReason({ practiceName, city, state: 'AR' }), `${practiceName} / ${city}`).toBeNull()
      }
    }
  })

  it('judges only what was typed — the city and state are optional on the form', () => {
    expect(graderJunkReason({ practiceName: 'Smile Bright Dental' })).toBeNull()
    expect(graderJunkReason({ practiceName: 'Smile Bright Dental', city: null, state: null })).toBeNull()
    expect(graderJunkReason({ practiceName: 'Smile Bright Dental', city: '  ', state: '  ' })).toBeNull()
  })

  it('one real word in the name is enough to keep it — only a name that is ALL noise is refused', () => {
    expect(graderJunkReason({ practiceName: 'g4Xwv1Nwlu Dental', state: 'TX' })).toBeNull()
    expect(graderJunkReason({ practiceName: 'g4Xwv1Nwlu Qz7pLm2Xra', state: 'TX' })).toBe('name')
  })

  it('a city with a digit in it is not a city', () => {
    expect(graderJunkReason({ practiceName: 'Smile Bright Dental', city: 'Austin2', state: 'TX' })).toBe('city')
  })

  it('has a sentence for each reason, and none of them explains the test', () => {
    for (const reason of ['state', 'city', 'name'] as const) {
      const words = GRADER_JUNK_MESSAGES[reason]
      expect(words.length).toBeGreaterThan(20)
      expect(words).not.toMatch(/robot|bot\b|spam|junk|random/i)
    }
  })

  it('catches what a random generator sends, at the rate that matters', () => {
    // A fixed-seed generator of the robots' shape: 10 alphanumerics for the
    // name, 10 for the city, 2 for the state. The three tests together must
    // refuse essentially all of it (measured: ~99.9%).
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    let seed = 20261208
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 0x100000000
    }
    const word = (n: number) => Array.from({ length: n }, () => alphabet[Math.floor(next() * alphabet.length)]).join('')
    const RUNS = 20000
    let passed = 0
    let passedNameAlone = 0
    for (let i = 0; i < RUNS; i++) {
      const s = { practiceName: word(10), city: word(10), state: word(2) }
      if (graderJunkReason(s) === null) passed++
      if (graderJunkReason({ practiceName: s.practiceName }) === null) passedNameAlone++
    }
    expect(passed / RUNS).toBeLessThan(0.005)
    // The name test on its own is the weakest of the three and still stops most.
    expect(passedNameAlone / RUNS).toBeLessThan(0.5)
  })
})

describe('isJunkGraderProspect', () => {
  const junk = {
    name: 'g4Xwv1Nwlu',
    city: 'mTiimv4E66',
    state: 'AF',
    emailSource: 'grader',
    intentSignal: 'grader_run',
    googlePlaceId: null,
    npiNumber: null,
  }

  it('is true for a grader-minted row with nothing real behind it and junk typed into it', () => {
    expect(isJunkGraderProspect(junk)).toBe(true)
  })

  it('never judges a row the engine tied to something real', () => {
    expect(isJunkGraderProspect({ ...junk, googlePlaceId: 'ChIJabc' })).toBe(false)
    expect(isJunkGraderProspect({ ...junk, npiNumber: '1234567893' })).toBe(false)
  })

  it('never judges a row the grader did not mint — discovery, a person, another hand-raiser', () => {
    expect(isJunkGraderProspect({ ...junk, emailSource: 'crawl' })).toBe(false)
    expect(isJunkGraderProspect({ ...junk, emailSource: null })).toBe(false)
    expect(isJunkGraderProspect({ ...junk, intentSignal: 'reply' })).toBe(false)
    expect(isJunkGraderProspect({ ...junk, intentSignal: null })).toBe(false)
  })

  it('keeps a real grader hand-raiser', () => {
    expect(isJunkGraderProspect({ ...junk, name: 'Smile Bright Dental', city: 'Austin', state: 'TX' })).toBe(false)
    expect(isJunkGraderProspect({ ...junk, name: 'Smile Bright Dental', city: null, state: null })).toBe(false)
  })
})
