/**
 * GRADER JUNK — pure.
 *
 * The public practice grader is a form anyone on the internet can post, and
 * the form-filling robots found it: a random string for the practice
 * ("g4Xwv1Nwlu"), a random string for the city ("mTiimv4E66"), two random
 * characters for the state ("AF", "J8"), and somebody else's real address
 * for the report. Each of those used to cost a Google lookup, land on the
 * owner's "call first" list as a hand-raiser, and send three emails from our
 * domain to a person who never asked for one.
 *
 * This is the one definition of "that is not a practice", read by
 *   - the form action, BEFORE anything is spent (the visitor gets a plain
 *     sentence naming the field — a person with a typo can fix it);
 *   - the cleanup sweep that sets aside the junk already on the list;
 *   - the call list's own read, so a row the sweep has not reached yet is
 *     never shown as a hand-raiser.
 *
 * It judges SHAPE, never words: no dictionary, no language guess. Three
 * tests, any one of which is enough —
 *   1. the state is typed and is not a US state or territory;
 *   2. the city carries a digit, or changes case twice inside one word
 *      (no US city does either: "McAllen" and "DeKalb" change once);
 *   3. the practice name is nothing but tokens that mix lowercase, an inner
 *      capital and a digit while changing character class four or more
 *      times ("Smiles4Kids" changes three times; a random string of ten
 *      averages between five and six).
 */

import { US_STATES } from './types/us-geo'

/** USPS codes the grader also accepts — a practice in San Juan is a practice. */
const US_TERRITORIES = ['PR', 'GU', 'VI', 'AS', 'MP'] as const

const STATE_CODES = new Set<string>([...US_STATES, ...US_TERRITORIES])

export function isUsStateCode(raw: string | null | undefined): boolean {
  return STATE_CODES.has((raw ?? '').trim().toUpperCase())
}

type CharClass = 'lower' | 'upper' | 'digit' | 'other'

function classOf(ch: string): CharClass {
  if (ch >= 'a' && ch <= 'z') return 'lower'
  if (ch >= 'A' && ch <= 'Z') return 'upper'
  if (ch >= '0' && ch <= '9') return 'digit'
  return 'other'
}

/** How many times a token moves between lowercase, UPPERCASE and digits —
 *  not counting the ordinary capital a word opens with ("Smile" is 0). */
export function classChanges(token: string): number {
  let changes = 0
  for (let i = 1; i < token.length; i++) {
    const prev = classOf(token[i - 1])
    const cur = classOf(token[i])
    if (prev === cur) continue
    if (i === 1 && prev === 'upper' && cur === 'lower') continue
    changes++
  }
  return changes
}

/** lowercase → UPPERCASE steps inside one token ("DeKalb" is 1). */
export function caseHumps(token: string): number {
  let humps = 0
  for (let i = 1; i < token.length; i++) {
    if (classOf(token[i - 1]) === 'lower' && classOf(token[i]) === 'upper') humps++
  }
  return humps
}

/** One unbroken run of letters and digits that reads as keyboard noise. */
export function looksLikeRandomToken(token: string): boolean {
  if (token.length < 6) return false
  if (!/^[A-Za-z0-9]+$/.test(token)) return false
  if (!/[a-z]/.test(token) || !/\d/.test(token)) return false
  if (!/[A-Z]/.test(token.slice(1))) return false
  return classChanges(token) >= 4
}

export type GraderJunkReason = 'state' | 'city' | 'name'

export interface GraderSubmissionShape {
  practiceName: string | null | undefined
  city?: string | null
  state?: string | null
}

/** Why a grader submission is not a practice — or null when it could be one. */
export function graderJunkReason(input: GraderSubmissionShape): GraderJunkReason | null {
  const state = (input.state ?? '').trim()
  if (state && !isUsStateCode(state)) return 'state'

  const city = (input.city ?? '').trim()
  if (city) {
    if (/\d/.test(city)) return 'city'
    if (city.split(/\s+/).some((t) => caseHumps(t) >= 2)) return 'city'
  }

  const tokens = (input.practiceName ?? '').trim().split(/\s+/).filter(Boolean)
  if (tokens.length > 0 && tokens.every(looksLikeRandomToken)) return 'name'
  return null
}

/** What the visitor reads. Each names the field: a person who mistyped can
 *  fix it, and none of them explains the test. */
export const GRADER_JUNK_MESSAGES: Record<GraderJunkReason, string> = {
  state: 'Use the two-letter code for your state, like TX.',
  city: 'That city doesn’t look right — check the spelling and try again.',
  name: 'That practice name doesn’t look right — check it and try again.',
}

/** The sentence a set-aside junk row carries in `quality_reasons`. */
export const GRADER_JUNK_SENTENCE = 'Not a real practice — a junk submission to the practice grader'

/** `prospect.suppressed_reason` for a grader row set aside as junk. */
export const GRADER_JUNK_REASON = 'junk'

export interface GraderProspectShape {
  name: string
  city: string | null
  state: string | null
  emailSource: string | null
  intentSignal: string | null
  googlePlaceId: string | null
  npiNumber: string | null
}

/**
 * A prospect the grader minted that was never tied to anything real — no
 * registry number, no Google listing — AND whose typed details are junk.
 * Both halves are required: a real practice with a mistyped state keeps its
 * seat, and nothing the engine discovered or a person added is ever judged.
 */
export function isJunkGraderProspect(p: GraderProspectShape): boolean {
  if (p.emailSource !== 'grader' || p.intentSignal !== 'grader_run') return false
  if (p.googlePlaceId || p.npiNumber) return false
  return graderJunkReason({ practiceName: p.name, city: p.city, state: p.state }) !== null
}
