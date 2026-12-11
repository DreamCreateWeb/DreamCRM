import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * THE GRADER FORM'S DOOR — the order of its guards is the whole point:
 * keyboard noise is refused by a pure test BEFORE the rate limiter is
 * touched and before a Google lookup, a call-list row or an email is spent
 * on it. The robots that found this form each used to buy all three.
 */

const { ipLimitMock, emailLimitMock, gradeMock, redirectMock } = vi.hoisted(() => ({
  ipLimitMock: vi.fn(async (_name?: string, _opts?: unknown) => true),
  emailLimitMock: vi.fn(async (_key?: string, _limit?: number, _windowMs?: number) => ({ allowed: true })),
  gradeMock: vi.fn(
    async (_input?: unknown): Promise<{ ok: true; token: string } | { ok: false; error: string }> => ({
      ok: true,
      token: 'a'.repeat(32),
    }),
  ),
  redirectMock: vi.fn((url: string) => {
    throw new Error('REDIRECT ' + url)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: redirectMock }))
vi.mock('@/lib/services/rate-limit', () => ({
  rateLimitPublicAction: ipLimitMock,
  checkRateLimit: emailLimitMock,
}))
vi.mock('@/lib/services/practice-grader', () => ({ runPracticeGrade: gradeMock }))

import { runGradeAction } from '@/app/(marketing)/grade/actions'
import { GRADER_JUNK_MESSAGES } from '@/lib/grader-junk'

function form(fields: Record<string, string>) {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

const REAL = {
  practiceName: 'Smile Bright Dental',
  email: 'Dr@SmileBright.com',
  city: 'Austin',
  state: 'TX',
  websiteUrl: 'smilebright.com',
}

beforeEach(() => {
  vi.clearAllMocks()
  ipLimitMock.mockResolvedValue(true)
  emailLimitMock.mockResolvedValue({ allowed: true })
  gradeMock.mockResolvedValue({ ok: true, token: 'a'.repeat(32) })
})

describe('runGradeAction', () => {
  it('a real practice goes straight through to its report', async () => {
    await expect(runGradeAction(form(REAL))).rejects.toThrow('REDIRECT /g/' + 'a'.repeat(32))
    expect(gradeMock).toHaveBeenCalledWith({
      practiceName: 'Smile Bright Dental',
      email: 'Dr@SmileBright.com',
      city: 'Austin',
      state: 'TX',
      websiteUrl: 'smilebright.com',
    })
  })

  it('refuses what the robots sent — and spends NOTHING on it: no limiter row, no lookup, no report', async () => {
    const res = await runGradeAction(
      form({ practiceName: 'g4Xwv1Nwlu', email: 'stranger@gmail.com', city: 'mTiimv4E66', state: 'AF' }),
    )
    expect(res).toEqual({ ok: false, error: GRADER_JUNK_MESSAGES.state })
    expect(ipLimitMock).not.toHaveBeenCalled()
    expect(emailLimitMock).not.toHaveBeenCalled()
    expect(gradeMock).not.toHaveBeenCalled()
    expect(redirectMock).not.toHaveBeenCalled()
  })

  it('names the field a person could fix — the city, then the name', async () => {
    expect(
      await runGradeAction(form({ practiceName: 'g4Xwv1Nwlu', email: 'a@b.com', city: 'mTiimv4E66', state: 'TX' })),
    ).toEqual({ ok: false, error: GRADER_JUNK_MESSAGES.city })
    expect(await runGradeAction(form({ practiceName: 'g4Xwv1Nwlu', email: 'a@b.com' }))).toEqual({
      ok: false,
      error: GRADER_JUNK_MESSAGES.name,
    })
    expect(gradeMock).not.toHaveBeenCalled()
  })

  it('the honeypot is still the first thing asked', async () => {
    const res = await runGradeAction(form({ ...REAL, company_website: 'http://spam.example' }))
    expect(res.ok).toBe(false)
    expect(ipLimitMock).not.toHaveBeenCalled()
    expect(gradeMock).not.toHaveBeenCalled()
  })

  it('the per-connection limit still stands in front of the spend', async () => {
    ipLimitMock.mockResolvedValue(false)
    const res = await runGradeAction(form(REAL))
    expect(res.ok).toBe(false)
    expect(emailLimitMock).not.toHaveBeenCalled()
    expect(gradeMock).not.toHaveBeenCalled()
  })

  it('one address gets three reports a day, whoever asks and from wherever — keyed on a digest, never the address', async () => {
    emailLimitMock.mockResolvedValue({ allowed: false })
    const res = await runGradeAction(form(REAL))
    expect(res).toEqual({
      ok: false,
      error: 'That address has had a few reports today already — they’re in its inbox. Try again tomorrow.',
    })
    expect(gradeMock).not.toHaveBeenCalled()

    const [key, limit, windowMs] = emailLimitMock.mock.calls[0] as [string, number, number]
    expect(key).toMatch(/^grader-email:[a-f0-9]{32}$/)
    expect(key).not.toContain('smilebright')
    expect(limit).toBe(3)
    expect(windowMs).toBe(24 * 60 * 60 * 1000)

    // The same address in another case is the same key; a different one is not.
    emailLimitMock.mockClear()
    await runGradeAction(form({ ...REAL, email: 'dr@smilebright.com' }))
    await runGradeAction(form({ ...REAL, email: 'other@smilebright.com' }))
    const keys = emailLimitMock.mock.calls.map((c) => c[0])
    expect(keys[0]).toBe(key)
    expect(keys[1]).not.toBe(key)
  })

  it('a grade that fails says why, and does not redirect', async () => {
    gradeMock.mockResolvedValue({ ok: false, error: 'That email doesn’t look deliverable — check it and try again.' })
    const res = await runGradeAction(form({ ...REAL, email: 'nope' }))
    expect(res).toEqual({ ok: false, error: 'That email doesn’t look deliverable — check it and try again.' })
    expect(redirectMock).not.toHaveBeenCalled()
  })
})
