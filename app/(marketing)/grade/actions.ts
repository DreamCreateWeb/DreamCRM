'use server'

import { createHash } from 'crypto'
import { redirect } from 'next/navigation'
import { looksLikeBot } from '@/lib/form-trust'
import { GRADER_JUNK_MESSAGES, graderJunkReason } from '@/lib/grader-junk'
import { checkRateLimit, rateLimitPublicAction } from '@/lib/services/rate-limit'
import { runPracticeGrade } from '@/lib/services/practice-grader'

/** Reports one address can be sent in a day. A practice re-grading after a
 *  fix runs it twice; a robot aiming our mail at a stranger runs it all day. */
const GRADES_PER_EMAIL_PER_DAY = 3
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The grader form submit — the marketing site's first server action, so it
 * wears the full public-form armor before any work happens, cheapest test
 * first:
 *   1. honeypot + time-trap (silent-ish drop);
 *   2. THE SHAPE TEST (`lib/grader-junk.ts`) — a state that is not a state,
 *      a city with digits in it, a practice name that is keyboard noise.
 *      Pure, and BEFORE anything is spent: the robots that pass (1) post
 *      random strings, and each one used to buy a Google lookup, a seat on
 *      the owner's call list and three emails to a stranger;
 *   3. the DB-backed per-IP rate limit (the grade does a live site fetch +
 *      a metered Places lookup — this is the spend gate);
 *   4. a per-ADDRESS limit, because the report is mailed to whatever
 *      address was typed and the robots rotate their IPs, not their victims.
 * On success the visitor lands straight on their tokenized report.
 */
export async function runGradeAction(
  formData: FormData,
): Promise<{ ok: false; error: string }> {
  if (looksLikeBot(formData)) {
    // Honeypot doctrine: no error worth learning from. The generic message
    // also covers the rare too-fast human, who just retries.
    return { ok: false, error: 'Something went wrong — give it another try.' }
  }

  const str = (name: string, max: number): string => {
    const v = formData.get(name)
    return typeof v === 'string' ? v.trim().slice(0, max) : ''
  }
  const practiceName = str('practiceName', 200)
  const email = str('email', 200)
  const city = str('city', 100)
  const state = str('state', 2)
  const websiteUrl = str('websiteUrl', 300)

  if (!practiceName) return { ok: false, error: 'Tell us your practice name.' }
  if (!email) return { ok: false, error: 'We need an email to send your report to.' }

  const junk = graderJunkReason({ practiceName, city, state })
  if (junk) return { ok: false, error: GRADER_JUNK_MESSAGES[junk] }

  if (!(await rateLimitPublicAction('grader', { limit: 4, windowMs: 10 * 60 * 1000 }))) {
    return { ok: false, error: 'A few grades just ran from your connection — give it a minute and try again.' }
  }
  // Keyed on a digest: the limiter's table has no business holding addresses.
  const emailKey = createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 32)
  const perEmail = await checkRateLimit(`grader-email:${emailKey}`, GRADES_PER_EMAIL_PER_DAY, DAY_MS)
  if (!perEmail.allowed) {
    return {
      ok: false,
      error: 'That address has had a few reports today already — they’re in its inbox. Try again tomorrow.',
    }
  }

  const res = await runPracticeGrade({
    practiceName,
    email,
    city: city || null,
    state: state || null,
    websiteUrl: websiteUrl || null,
  })
  if (!res.ok) return { ok: false, error: res.error }
  redirect(`/g/${res.token}`)
}
