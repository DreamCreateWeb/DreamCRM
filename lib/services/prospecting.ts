import 'server-only'
import { and, asc, desc, eq, exists, gt, gte, ilike, inArray, isNotNull, isNull, ne, notInArray, or, sql } from 'drizzle-orm'
import { db, schema } from '@/lib/db'
import { newId } from '@/lib/utils'
import {
  resolveProspectingConfig,
  LOSS_REASON_LABELS,
  CALL_OUTCOME_LABELS,
  REACHED_CALL_OUTCOMES,
  listingAltNote,
  parseVerification,
  type ProspectingConfig,
  type ProspectFilters,
  type ProspectFunnelStats,
  type ProspectListRow,
  type ProspectLossReason,
  type ProspectQualityCounts,
  type ProspectCallOutcome,
  type DuplicateCandidate,
  type WinLossReport,
} from '@/lib/types/prospecting'
import { survivorOf } from './prospect-dedupe'
import { wakeStatus } from '@/lib/prospect-decay'
import {
  BAD_PHONE_STATUSES,
  type ProspectPhoneLineType,
  type ProspectPhoneStatus,
  type ProspectQualityBand,
} from '@/lib/db/schema/prospecting'
import { computeQualityScore, qualityInput } from '@/lib/prospect-quality'
import { nanpDigits, validateNanp } from '@/lib/phone-nanp'
import { SEGMENT_LABELS, type OutreachSegment } from '@/lib/types/prospecting'
import { stateZip3Prefixes, stateTimeZone } from '@/lib/types/us-geo'
import { SYSTEM_FOLLOWUP_REASONS, followUpForOutcome } from '@/lib/prospect-followup'
import { domainMatchesWebsite, isDisposableDomain, isFreeProvider, parseEmail } from '@/lib/prospect-email'
import { lossReasonForSuppression } from '@/lib/prospect-learnings'
import { relativeDayTime, callWindowScore, communicatedNextStep, type CallWindow } from '@/lib/prospect-when'
import { GRADER_JUNK_REASON, isJunkGraderProspect } from '@/lib/grader-junk'
import { needsFirstLookWhere } from './prospect-listing-check'
import { prospectsAGradeRunFound } from './grader-junk-sweep'

/**
 * Prospecting core — Dream Create's own outbound growth engine. Queries,
 * config, and metering for the platform-global prospect tables. Every
 * caller is a requirePlatformAdmin() server action or a CRON_SECRET cron;
 * these tables are platform-operator data, not tenant data (see the schema
 * header for the scoping rationale).
 */

// ── Manual entry (clinics the owner cold-called, not NPPES discovery) ───────

/**
 * Add a clinic the owner personally called + is working by hand — the manual
 * on-ramp into the pipeline (discovery normally only fills it from NPPES). It
 * lands as a warm, human-sourced lead in the CALL LIST (status 'call_list' +
 * a demo_request intent), so it shows up alongside the hot inbound ones in the
 * daily briefing and the working table — but NOT in the auto-enroll pool (that
 * pulls status='enriched' only), so a hand-worked prospect never gets a cold
 * drip email. npi + dedupeHash stay null (Postgres allows many null uniques),
 * so this never collides with a discovered row.
 */
export async function addManualProspect(input: {
  name: string
  contactName?: string | null
  phone?: string | null
  email?: string | null
  addressLine1?: string | null
  city?: string | null
  state?: string | null
  websiteUrl?: string | null
  /** Free-text call notes — what they said, what they want to see. Seeds the
   *  intent summary + talking points so the deal room + call card have context. */
  note?: string | null
  /** True when a demo came out of the call (logs the call as demo_booked). */
  demoBooked?: boolean
  calledByUserId?: string | null
}): Promise<{ id: string }> {
  const id = newId('pros')
  const email = input.email?.trim().toLowerCase() || null
  const rawSite = input.websiteUrl?.trim() || null
  const websiteUrl = rawSite ? (/^https?:\/\//.test(rawSite) ? rawSite : `https://${rawSite}`) : null
  const state = input.state?.trim().toUpperCase().slice(0, 2) || null
  const note = input.note?.trim() || null
  await db.insert(schema.prospect).values({
    id,
    name: input.name.trim(),
    authorizedOfficialName: input.contactName?.trim() || null,
    // NANP ten digits — a typed "+1 (404) 555-1212" drops its country code
    // here, so the stored number, the syntax check and the carrier check
    // all see the same ten. Typed by a human: `caller` — no registry or
    // listing ever replaces it (the P-01 guard, pinned at the write since
    // the P-04 fix pass).
    phone: input.phone ? nanpDigits(input.phone) || null : null,
    phoneSource: input.phone && nanpDigits(input.phone) ? 'caller' : null,
    email,
    emailSource: email ? 'manual' : null,
    addressLine1: input.addressLine1?.trim() || null,
    city: input.city?.trim() || null,
    state,
    // Prospect-facing times (demo confirmation, reminders) render in this tz.
    timezone: stateTimeZone(state),
    websiteUrl,
    // Typed by a human — no listing ever clears it.
    websiteSource: websiteUrl ? 'manual' : null,
    status: 'call_list',
    scoreBand: 'warm',
    intentSignal: 'demo_request',
    intentAt: new Date(),
    intentSummary: note || 'Added by hand — sourced from an outbound call.',
    talkingPoints: note ? [note] : null,
  })
  // A manual add represents a call that already happened — log it so the clinic
  // correctly shows as "communicated" on the pipeline board (a called clinic is
  // past the untouched-prospect stage). demo_booked when a demo came out of it.
  await db.insert(schema.prospectCallLog).values({
    id: newId('pcall'),
    prospectId: id,
    outcome: input.demoBooked ? 'demo_booked' : 'callback',
    note: note,
    calledByUserId: input.calledByUserId ?? null,
  })
  return { id }
}

/**
 * Mint a prospect from a PUBLIC grader run (marketing-engine slice 2) —
 * someone we'd never discovered just handed us their practice name, email,
 * and website, and read their own gaps. Warm by definition, so it lands on
 * the call list like a demo request — but UNLIKE addManualProspect it logs
 * NO call (no call happened; a fake log would make the pipeline lie about
 * who's been talked to).
 */
export async function addGraderProspect(input: {
  name: string
  email: string
  city?: string | null
  state?: string | null
  websiteUrl?: string | null
  gradeSummary?: string | null
  /** Where the warm signal came from. Default: the public grader. The
   *  conference capture (Part 10.8) mints with 'event' / 'event_met'. */
  intent?: { emailSource: 'grader' | 'event'; signal: 'grader_run' | 'event_met' }
}): Promise<{ id: string }> {
  const id = newId('pros')
  const intent = input.intent ?? { emailSource: 'grader', signal: 'grader_run' }
  const rawSite = input.websiteUrl?.trim() || null
  const websiteUrl = rawSite ? (/^https?:\/\//.test(rawSite) ? rawSite : `https://${rawSite}`) : null
  const state = input.state?.trim().toUpperCase().slice(0, 2) || null
  await db.insert(schema.prospect).values({
    id,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    emailSource: intent.emailSource,
    city: input.city?.trim() || null,
    state,
    timezone: stateTimeZone(state),
    websiteUrl,
    // The practice typed its own site — no listing ever clears it.
    websiteSource: websiteUrl ? 'manual' : null,
    status: 'call_list',
    scoreBand: 'warm',
    intentSignal: intent.signal,
    intentAt: new Date(),
    intentSummary: input.gradeSummary || 'Ran the practice grader on the marketing site.',
  })
  return { id }
}

/**
 * Is this clinic likely already in the pipeline? Checked before a manual add so
 * the owner doesn't create a duplicate of a discovered (or previously-added)
 * prospect. Matches on normalized phone first (strongest signal), then on an
 * exact name + state match. Returns the existing row's headline fields for the
 * "already in your pipeline — open it?" prompt, or null.
 */
export async function findExistingProspect(input: {
  phone?: string | null
  name: string
  state?: string | null
}): Promise<{ id: string; name: string; city: string | null; status: string } | null> {
  const cols = {
    id: schema.prospect.id,
    name: schema.prospect.name,
    city: schema.prospect.city,
    status: schema.prospect.status,
  }
  // A merged duplicate is not "already in the pipeline" — its survivor is,
  // and the survivor carries the same phone / name, so it answers instead.
  const notMerged = notInArray(schema.prospect.status, ['merged'])
  // The same NANP ten digits the writers store (a typed "+1 (404) 555-1212"
  // is '4045551212' on the row) — and the eleven a legacy row still carries.
  const phone = nanpDigits(input.phone)
  if (phone.length >= 7) {
    const [byPhone] = await db
      .select(cols)
      .from(schema.prospect)
      .where(
        and(
          phone.length === 10 ? inArray(schema.prospect.phone, [phone, `1${phone}`]) : eq(schema.prospect.phone, phone),
          notMerged,
        ),
      )
      .limit(1)
    if (byPhone) return byPhone
  }
  const name = input.name.trim().toLowerCase()
  const state = input.state?.trim().toUpperCase().slice(0, 2) || null
  const [byName] = await db
    .select(cols)
    .from(schema.prospect)
    .where(
      and(
        sql`lower(${schema.prospect.name}) = ${name}`,
        state ? eq(schema.prospect.state, state) : sql`true`,
        notMerged,
      ),
    )
    .limit(1)
  return byName ?? null
}

// ── Pipeline board (the Kanban) ─────────────────────────────────────────────

/** Prospects we treat as closed/off-board (won or lost). */
const PIPELINE_TERMINAL = ['converted', 'suppressed', 'disqualified', 'not_interested']
/** …plus the hygiene states (P-03): a merged duplicate lives on under its
 *  survivor, a resting row is off every working surface until it wakes. */
const OFF_BOARD = [...PIPELINE_TERMINAL, 'merged', 'dormant']

/** Colors the card's next-step line: what to DO, not just what happened. */
export type PipelineCardTone = 'due' | 'reply' | 'quiet'

export interface PipelineCard {
  prospectId: string
  name: string
  city: string | null
  state: string | null
  /** One-line next step / context (a demo time, "Replied — call them", …). */
  subtitle: string | null
  href: string
  /** Time-sensitive — a booked demo happening today or tomorrow. */
  soon?: boolean
  /** Semantic color for the subtitle (Communicated cards' next-step). */
  tone?: PipelineCardTone
}

export interface PipelineBoard {
  /**
   * Untouched leads (not yet communicated or demoed) + the grand total tracked,
   * plus the warmth breakdown of the waiting pool (hot/warm/cool, cool absorbing
   * low + unscored) so the count reads as a quality signal, not just a number.
   */
  prospects: { count: number; tracked: number; hot: number; warm: number; cool: number }
  communicated: { count: number; cards: PipelineCard[] }
  demoScheduled: { count: number; cards: PipelineCard[] }
  demoCompleted: { count: number; cards: PipelineCard[] }
}

/** A booked demo this close counts as "soon" — earns the highlight treatment. */
const SOON_WINDOW_MS = 36 * 60 * 60 * 1000

/**
 * The pipeline board — every active prospect projected onto its FURTHEST stage:
 *
 *   Prospects → Communicated → Demo Scheduled → Demo Completed
 *
 * Derived purely from data (no stage column, no dragging): a prospect is
 * "communicated" once it has an AI outreach touch or a logged call; "demo
 * scheduled" once it has a booked meeting in the future; "demo completed" once
 * that meeting's time has passed. It moves itself. Won/lost drop off the board.
 */
export async function getPipelineBoard(opts?: { now?: Date; perColumn?: number }): Promise<PipelineBoard> {
  const now = opts?.now ?? new Date()
  const per = opts?.perColumn ?? 6
  const config = await getProspectingConfig()
  const hostTz = config.booking.hostTimeZone || 'America/New_York'
  // Humanize demo times relative to the host's today ("Today · 2:00 PM",
  // "Tomorrow · …", weekday, else absolute) — shared with the demos page.
  const fmtWhen = (d: Date) => relativeDayTime(d, hostTz, now)

  const p = schema.prospect
  const detail = `/platform/prospecting?prospect=`

  // Demos joined to active prospects → each prospect's soonest-upcoming or
  // most-recent-past meeting.
  const meetings = await db
    .select({
      prospectId: schema.prospectMeeting.prospectId,
      scheduledAt: schema.prospectMeeting.scheduledAt,
      mstatus: schema.prospectMeeting.status,
      name: p.name,
      city: p.city,
      state: p.state,
    })
    .from(schema.prospectMeeting)
    .innerJoin(p, eq(p.id, schema.prospectMeeting.prospectId))
    .where(
      and(
        inArray(schema.prospectMeeting.status, ['booked', 'completed', 'no_show']),
        isNotNull(schema.prospectMeeting.scheduledAt),
        notInArray(p.status, OFF_BOARD),
      ),
    )
    .orderBy(desc(schema.prospectMeeting.scheduledAt))

  const upById = new Map<string, { card: PipelineCard; ms: number }>()
  const doneById = new Map<string, { card: PipelineCard; ms: number }>()
  for (const m of meetings) {
    if (!m.scheduledAt) continue
    const ms = m.scheduledAt.getTime()
    const card: PipelineCard = {
      prospectId: m.prospectId,
      name: m.name,
      city: m.city,
      state: m.state,
      subtitle: fmtWhen(m.scheduledAt),
      href: `${detail}${m.prospectId}`,
      soon: ms > now.getTime() && ms - now.getTime() <= SOON_WINDOW_MS,
    }
    if (ms > now.getTime() && m.mstatus === 'booked') {
      const cur = upById.get(m.prospectId)
      if (!cur || ms < cur.ms) upById.set(m.prospectId, { card, ms }) // soonest
    } else {
      const cur = doneById.get(m.prospectId)
      if (!cur || ms > cur.ms) doneById.set(m.prospectId, { card, ms }) // most recent
    }
  }
  // An upcoming demo outranks a past one for the same prospect.
  upById.forEach((_v, pid) => doneById.delete(pid))
  const demoIds = new Set<string>([...Array.from(upById.keys()), ...Array.from(doneById.keys())])
  const scheduledCards = Array.from(upById.values()).sort((a, b) => a.ms - b.ms).map((x) => x.card)
  const completedCards = Array.from(doneById.values()).sort((a, b) => b.ms - a.ms).map((x) => x.card)

  // Communicated: an AI outreach touch (sent) OR a logged call — minus anyone
  // already in a demo stage. We also pull the follow-up state + the most
  // recent contact so each card can say what to DO next, not just that we
  // talked. lastContactAt = latest of a sent touch or a logged call (GREATEST
  // skips nulls in Postgres).
  const commRows = await db
    .select({
      id: p.id,
      name: p.name,
      city: p.city,
      state: p.state,
      intentSignal: p.intentSignal,
      intentAt: p.intentAt,
      nextFollowUpAt: p.nextFollowUpAt,
      followUpReason: p.followUpReason,
      lastContactAt: sql<string | null>`GREATEST(
        (SELECT MAX(${schema.outreachTouchLog.sentAt}) FROM ${schema.outreachTouchLog}
           WHERE ${schema.outreachTouchLog.prospectId} = ${p.id} AND ${schema.outreachTouchLog.status} = 'sent'),
        (SELECT MAX(${schema.prospectCallLog.createdAt}) FROM ${schema.prospectCallLog}
           WHERE ${schema.prospectCallLog.prospectId} = ${p.id})
      )`,
    })
    .from(p)
    .where(
      and(
        notInArray(p.status, OFF_BOARD),
        or(
          exists(
            db
              .select({ x: sql`1` })
              .from(schema.outreachTouchLog)
              .where(
                and(
                  eq(schema.outreachTouchLog.prospectId, p.id),
                  eq(schema.outreachTouchLog.status, 'sent'),
                ),
              ),
          ),
          exists(
            db
              .select({ x: sql`1` })
              .from(schema.prospectCallLog)
              .where(eq(schema.prospectCallLog.prospectId, p.id)),
          ),
        ),
      ),
    )
    .orderBy(desc(p.intentAt))

  const commActive = commRows.filter((r) => !demoIds.has(r.id))
  const communicatedCards: PipelineCard[] = commActive.slice(0, per).map((r) => {
    const step = communicatedNextStep(r, now)
    return {
      prospectId: r.id,
      name: r.name,
      city: r.city,
      state: r.state,
      subtitle: step.subtitle,
      tone: step.tone,
      href: `${detail}${r.id}`,
    }
  })

  // Pull id + band for every active prospect so we can both total them and
  // tally the warmth of the *untouched* pool (excluding anyone already
  // communicated or in a demo stage) — a few thousand rows at most.
  const activeRows = await db
    .select({ id: p.id, band: p.scoreBand })
    .from(p)
    .where(notInArray(p.status, OFF_BOARD))
  const activeTotal = activeRows.length

  const worked = new Set<string>([...commActive.map((r) => r.id), ...Array.from(demoIds)])
  let hot = 0
  let warm = 0
  let cool = 0 // absorbs cool + low + unscored
  for (const r of activeRows) {
    if (worked.has(r.id)) continue
    if (r.band === 'hot') hot++
    else if (r.band === 'warm') warm++
    else cool++
  }

  const communicatedCount = commActive.length
  const untouched = Math.max(0, activeTotal - communicatedCount - scheduledCards.length - completedCards.length)

  return {
    prospects: { count: untouched, tracked: activeTotal, hot, warm, cool },
    communicated: { count: communicatedCount, cards: communicatedCards },
    demoScheduled: { count: scheduledCards.length, cards: scheduledCards.slice(0, per) },
    demoCompleted: { count: completedCards.length, cards: completedCards.slice(0, per) },
  }
}

// ── Pipeline momentum (this-week flow, week-over-week) ──────────────────────

/** One momentum metric: this-week count + the prior week's, for a delta. */
export interface MomentumMetric {
  now: number
  prev: number
}
export interface PipelineMomentum {
  /** Emails the hunter sent + calls you logged. */
  reachedOut: MomentumMetric
  /** Replies that came back. */
  replies: MomentumMetric
  /** Demos that got a time on the calendar. */
  demosBooked: MomentumMetric
  /** Prospects that became paying clinics. */
  won: MomentumMetric
}

/**
 * The machine's FLOW over the trailing 7 days, paired with the 7 days before
 * it so each number reads as momentum, not just a total. Complements the board
 * (a snapshot) and the briefing (today's actions): this answers "are we
 * building?". All windows are rolling from `now` — no timezone bucketing
 * needed, these are volume counts, not day labels.
 */
export async function getPipelineMomentum(opts?: { now?: Date }): Promise<PipelineMomentum> {
  const now = opts?.now ?? new Date()
  const DAY = 24 * 60 * 60 * 1000
  const w1 = new Date(now.getTime() - 7 * DAY) // start of the current week window
  const w2 = new Date(now.getTime() - 14 * DAY) // start of the prior week window

  // count(*) FILTER split: rows in [w1, now] → cur; rows in [w2, w1) → prev.
  const split = (col: ReturnType<typeof sql>) => ({
    cur: sql<number>`count(*) filter (where ${col} >= ${w1})::int`,
    prev: sql<number>`count(*) filter (where ${col} >= ${w2} and ${col} < ${w1})::int`,
  })

  const sc = schema.outreachTouchLog.sentAt
  const [sends = { cur: 0, prev: 0 }] = await db
    .select(split(sql`${sc}`))
    .from(schema.outreachTouchLog)
    .where(and(inArray(schema.outreachTouchLog.channel, ['resend', 'gmail']), sql`${sc} >= ${w2}`))

  const cc = schema.prospectCallLog.createdAt
  const [calls = { cur: 0, prev: 0 }] = await db
    .select(split(sql`${cc}`))
    .from(schema.prospectCallLog)
    .where(sql`${cc} >= ${w2}`)

  const ec = schema.outreachEvent.occurredAt
  const [replies = { cur: 0, prev: 0 }] = await db
    .select(split(sql`${ec}`))
    .from(schema.outreachEvent)
    .where(and(eq(schema.outreachEvent.type, 'reply'), sql`${ec} >= ${w2}`))

  const bc = schema.prospectMeeting.bookedAt
  const [demos = { cur: 0, prev: 0 }] = await db
    .select(split(sql`${bc}`))
    .from(schema.prospectMeeting)
    .where(and(isNotNull(bc), sql`${bc} >= ${w2}`))

  const oc = schema.prospect.outcomeAt
  const [won = { cur: 0, prev: 0 }] = await db
    .select(split(sql`${oc}`))
    .from(schema.prospect)
    .where(and(eq(schema.prospect.status, 'converted'), isNotNull(oc), sql`${oc} >= ${w2}`))

  return {
    reachedOut: { now: sends.cur + calls.cur, prev: sends.prev + calls.prev },
    replies: { now: replies.cur, prev: replies.prev },
    demosBooked: { now: demos.cur, prev: demos.prev },
    won: { now: won.cur, prev: won.prev },
  }
}

export interface CommItem {
  kind: 'email' | 'call' | 'reply'
  prospectId: string
  prospectName: string
  city: string | null
  title: string
  detail: string | null
  at: Date
  href: string
}

const CALL_OUTCOME_LABEL: Record<string, string> = {
  demo_booked: 'Demo booked',
  callback: 'Spoke — following up',
  no_answer: 'No answer',
  voicemail: 'Left a voicemail',
  not_interested: 'Not interested',
  won: 'Won',
}

/**
 * Every communication that's gone out (or come back) — AI outreach emails,
 * logged calls, and replies — merged into one reverse-chronological feed for
 * the "All communications" page.
 */
export async function listCommunications(limit = 120): Promise<CommItem[]> {
  const p = schema.prospect
  const href = (id: string) => `/platform/prospecting?prospect=${id}`

  const [touches, calls, replies] = await Promise.all([
    db
      .select({
        prospectId: schema.outreachTouchLog.prospectId,
        name: p.name,
        city: p.city,
        subject: schema.outreachTouchLog.subject,
        channel: schema.outreachTouchLog.channel,
        at: schema.outreachTouchLog.sentAt,
      })
      .from(schema.outreachTouchLog)
      .innerJoin(p, eq(p.id, schema.outreachTouchLog.prospectId))
      .where(eq(schema.outreachTouchLog.status, 'sent'))
      .orderBy(desc(schema.outreachTouchLog.sentAt))
      .limit(limit),
    db
      .select({
        prospectId: schema.prospectCallLog.prospectId,
        name: p.name,
        city: p.city,
        outcome: schema.prospectCallLog.outcome,
        note: schema.prospectCallLog.note,
        at: schema.prospectCallLog.createdAt,
      })
      .from(schema.prospectCallLog)
      .innerJoin(p, eq(p.id, schema.prospectCallLog.prospectId))
      .orderBy(desc(schema.prospectCallLog.createdAt))
      .limit(limit),
    db
      .select({
        prospectId: schema.outreachEvent.prospectId,
        name: p.name,
        city: p.city,
        at: schema.outreachEvent.occurredAt,
      })
      .from(schema.outreachEvent)
      .innerJoin(p, eq(p.id, schema.outreachEvent.prospectId))
      .where(eq(schema.outreachEvent.type, 'reply'))
      .orderBy(desc(schema.outreachEvent.occurredAt))
      .limit(limit),
  ])

  const items: CommItem[] = []
  for (const t of touches) {
    items.push({
      kind: 'email',
      prospectId: t.prospectId,
      prospectName: t.name,
      city: t.city,
      title: t.subject,
      detail: t.channel === 'dry_run' ? 'Dry run — not actually sent' : `Sent via ${t.channel}`,
      at: t.at as Date,
      href: href(t.prospectId),
    })
  }
  for (const c of calls) {
    items.push({
      kind: 'call',
      prospectId: c.prospectId,
      prospectName: c.name,
      city: c.city,
      title: CALL_OUTCOME_LABEL[c.outcome] ?? 'Call',
      detail: c.note,
      at: c.at as Date,
      href: href(c.prospectId),
    })
  }
  for (const r of replies) {
    items.push({
      kind: 'reply',
      prospectId: r.prospectId,
      prospectName: r.name,
      city: r.city,
      title: 'They replied',
      detail: null,
      at: r.at as Date,
      href: href(r.prospectId),
    })
  }
  items.sort((a, b) => b.at.getTime() - a.at.getTime())
  return items.slice(0, limit)
}

// ── Config (singleton row, resolve-with-defaults) ──────────────────────────

export async function getProspectingConfig(): Promise<ProspectingConfig> {
  const [row] = await db
    .select({ config: schema.prospectingConfig.config })
    .from(schema.prospectingConfig)
    .where(eq(schema.prospectingConfig.id, 'default'))
    .limit(1)
  return resolveProspectingConfig(row?.config ?? null)
}

export async function updateProspectingConfig(
  patch: Partial<ProspectingConfig>,
): Promise<ProspectingConfig> {
  const current = await getProspectingConfig()
  const next: ProspectingConfig = resolveProspectingConfig({ ...current, ...patch })
  await db
    .insert(schema.prospectingConfig)
    .values({ id: 'default', config: next, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.prospectingConfig.id,
      set: { config: next, updatedAt: new Date() },
    })
  // Newly enabled states get their discovery tasks seeded immediately.
  for (const state of next.enabledStates) {
    if (!current.enabledStates.includes(state)) await seedDiscoveryTasks(state)
  }
  return next
}

// ── Counters (platform-global metering) ────────────────────────────────────

/** 'YYYY-MM' for monthly budgets. */
export function counterMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7)
}
/** 'YYYY-MM-DD' for the daily send cap. */
export function counterDay(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export async function bumpProspectingCounter(
  period: string,
  kind: string,
  by = 1,
): Promise<void> {
  await db
    .insert(schema.prospectingCounter)
    .values({ id: newId('pctr'), period, kind, count: by, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [schema.prospectingCounter.period, schema.prospectingCounter.kind],
      set: {
        count: sql`${schema.prospectingCounter.count} + ${by}`,
        updatedAt: new Date(),
      },
    })
}

export async function getProspectingCounter(period: string, kind: string): Promise<number> {
  const [row] = await db
    .select({ count: schema.prospectingCounter.count })
    .from(schema.prospectingCounter)
    .where(
      and(
        eq(schema.prospectingCounter.period, period),
        eq(schema.prospectingCounter.kind, kind),
      ),
    )
    .limit(1)
  return row?.count ?? 0
}

// ── Discovery task seeding ─────────────────────────────────────────────────

/** Seed the state's zip3 task grid (idempotent — conflict rows skipped). */
export async function seedDiscoveryTasks(state: string): Promise<number> {
  const prefixes = stateZip3Prefixes(state)
  if (prefixes.length === 0) return 0
  const rows = prefixes.map((zipPrefix) => ({
    id: newId('pdt'),
    state,
    zipPrefix,
    status: 'pending' as const,
  }))
  await db.insert(schema.prospectDiscoveryTask).values(rows).onConflictDoNothing()
  return rows.length
}

// ── Prospect queries ───────────────────────────────────────────────────────

const LIST_PAGE_SIZE = 50

export async function listProspects(
  filters: ProspectFilters,
  page = 1,
): Promise<{ rows: ProspectListRow[]; total: number; pageSize: number }> {
  const conds = []
  if (filters.state) conds.push(eq(schema.prospect.state, filters.state))
  if (filters.chain) {
    // The chains set aside (P-04) — hidden by default like Merged, one
    // chip away.
    conds.push(eq(schema.prospect.status, 'disqualified'), eq(schema.prospect.suppressedReason, 'chain'))
  } else if (filters.status) conds.push(eq(schema.prospect.status, filters.status))
  // Hygiene (P-03): merged duplicates and resting rows leave the default
  // view; each has its own filter chip. So do the chains (P-04).
  else
    conds.push(
      notInArray(schema.prospect.status, ['merged', 'dormant']),
      or(isNull(schema.prospect.suppressedReason), ne(schema.prospect.suppressedReason, 'chain')),
    )
  if (filters.scoreBand) conds.push(eq(schema.prospect.scoreBand, filters.scoreBand))
  if (filters.qualityBand) {
    // A quality band only means something for the pool the floor applies
    // to — the same statuses getQualityCounts tallies, so a chip's count is
    // the rows it filters to (a disqualified row's "parked" is just gone).
    // With an explicit status the band filters WITHIN that status instead:
    // "converted + best" lists the converted practices whose band is best,
    // never an always-empty page.
    conds.push(eq(schema.prospect.qualityBand, filters.qualityBand))
    if (!filters.status) conds.push(inArray(schema.prospect.status, [...SERVABLE_STATUSES]))
  }
  if (filters.hasWebsite === true) conds.push(isNotNull(schema.prospect.websiteUrl))
  if (filters.hasWebsite === false) conds.push(isNull(schema.prospect.websiteUrl))
  if (filters.search?.trim()) {
    const q = `%${filters.search.trim()}%`
    conds.push(
      or(
        ilike(schema.prospect.name, q),
        ilike(schema.prospect.city, q),
        ilike(schema.prospect.authorizedOfficialName, q),
      ),
    )
  }
  const where = conds.length ? and(...conds) : undefined

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(where)

  const rows = await db
    .select({
      id: schema.prospect.id,
      name: schema.prospect.name,
      city: schema.prospect.city,
      state: schema.prospect.state,
      phone: schema.prospect.phone,
      email: schema.prospect.email,
      websiteUrl: schema.prospect.websiteUrl,
      googleRatingTenths: schema.prospect.googleRatingTenths,
      reviewCount: schema.prospect.reviewCount,
      status: schema.prospect.status,
      scoreBand: schema.prospect.scoreBand,
      opportunityScore: schema.prospect.opportunityScore,
      intentSignal: schema.prospect.intentSignal,
      intentAt: schema.prospect.intentAt,
      authorizedOfficialName: schema.prospect.authorizedOfficialName,
      createdAt: schema.prospect.createdAt,
      qualityScore: schema.prospect.qualityScore,
      qualityBand: schema.prospect.qualityBand,
      qualityReasons: schema.prospect.qualityReasons,
      phoneStatus: schema.prospect.phoneStatus,
      phoneLineType: schema.prospect.phoneLineType,
      verifiedAt: schema.prospect.verifiedAt,
      assignedCallerId: schema.prospect.assignedCallerId,
      mergedIntoProspectId: schema.prospect.mergedIntoProspectId,
      suppressedReason: schema.prospect.suppressedReason,
    })
    .from(schema.prospect)
    .where(where)
    .orderBy(
      // Hottest opportunities first, then freshest.
      sql`${schema.prospect.opportunityScore} DESC NULLS LAST`,
      desc(schema.prospect.createdAt),
    )
    .limit(LIST_PAGE_SIZE)
    .offset((Math.max(1, page) - 1) * LIST_PAGE_SIZE)

  // The survivors' names for the "Merged into …" line (only the merged view
  // ever has any).
  const survivorIds = Array.from(new Set(rows.map((r) => r.mergedIntoProspectId).filter((v): v is string => Boolean(v))))
  const survivorNames = new Map<string, string>()
  if (survivorIds.length > 0) {
    const survivors = await db
      .select({ id: schema.prospect.id, name: schema.prospect.name })
      .from(schema.prospect)
      .where(inArray(schema.prospect.id, survivorIds))
    for (const s of survivors) survivorNames.set(s.id, s.name)
  }

  return {
    rows: rows.map((r) => ({
      ...r,
      qualityReasons: Array.isArray(r.qualityReasons) ? (r.qualityReasons as string[]) : [],
      mergedIntoProspectId: r.mergedIntoProspectId ?? null,
      mergedIntoName: r.mergedIntoProspectId ? (survivorNames.get(r.mergedIntoProspectId) ?? null) : null,
      suppressedReason: r.suppressedReason ?? null,
    })) as ProspectListRow[],
    total: total ?? 0,
    pageSize: LIST_PAGE_SIZE,
  }
}

// ── Quality (P-01) ─────────────────────────────────────────────────────────

/** Statuses a prospect can be served from — the pool the floor applies to. */
const SERVABLE_STATUSES = ['enriched', 'queued', 'contacted', 'engaged', 'call_list'] as const

/**
 * THE ONE FLOOR PREDICATE: quality_score ≥ the floor — AND never a
 * parked-band row, never a hard zero, whatever the floor says. A floor of
 * 20 does not serve a 25 the drawer calls "Parked — not served"; a floor of
 * 0 does not serve a dead website. Unverified rows (null) never pass. The
 * phone queue, Call Mode's phone-first bucket and the hunter all read it.
 */
export function servableAboveFloor(floor: number) {
  return and(
    gte(schema.prospect.qualityScore, floor),
    gt(schema.prospect.qualityScore, 0),
    ne(schema.prospect.qualityBand, 'parked'),
  )
}

/** A number nobody has marked invalid / disconnected / wrong. */
function phoneOk() {
  return or(isNull(schema.prospect.phoneStatus), notInArray(schema.prospect.phoneStatus, [...BAD_PHONE_STATUSES]))
}

/** Not in a cold caller's queue (P-02) — the owner's own dial surfaces never
 *  show a practice a caller is already working, so nobody double-dials. */
function notAssignedToCaller() {
  return isNull(schema.prospect.assignedCallerId)
}

/** THE release hook (P-02): after a write that can make a row unservable
 *  for a cold caller — a no, a suppression, a conversion, a closed practice,
 *  a bad number — free the caller's slot. One self-checking UPDATE in
 *  lib/services/prospect-caller-release.ts; best-effort by contract. */
async function releaseCallerSlot(prospectId: string): Promise<void> {
  const { releaseIfUnservable } = await import('./prospect-caller-release')
  await releaseIfUnservable(prospectId)
}

/**
 * Live-pool quality counts: per band, the never-verified backlog, how many
 * best-band prospects are dialable right now, and a 5-point histogram the
 * settings slider reads to say "N above / M below" for any floor.
 */
export async function getQualityCounts(): Promise<ProspectQualityCounts> {
  const live = inArray(schema.prospect.status, [...SERVABLE_STATUSES])
  const bandRows = await db
    .select({ band: schema.prospect.qualityBand, n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(and(live, isNotNull(schema.prospect.qualityBand)))
    .groupBy(schema.prospect.qualityBand)
  const by = new Map(bandRows.map((r) => [r.band, r.n]))
  const [unverifiedRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    // Never verified, OR verified while Google could not be asked — the
    // same backlog the sweep's first bucket works through.
    .where(and(live, needsFirstLookWhere()))
  const [bestRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(and(live, eq(schema.prospect.qualityBand, 'best'), isNotNull(schema.prospect.phone), phoneOk()))
  // The histogram counts only rows a floor COULD serve — the same two legs
  // the floor predicate carries beyond "≥ floor" (never a parked band, never
  // a hard zero) — so the slider's "N at or above" is exactly what
  // servableAboveFloor(N) serves; the parked rows are their own count.
  const scoreRows = await db
    .select({ score: schema.prospect.qualityScore, n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(and(live, isNotNull(schema.prospect.qualityScore), gt(schema.prospect.qualityScore, 0), ne(schema.prospect.qualityBand, 'parked')))
    .groupBy(schema.prospect.qualityScore)
  const scoreBuckets = Array.from({ length: 21 }, () => 0)
  for (const r of scoreRows) {
    if (r.score == null || r.score <= 0) continue
    const i = Math.max(0, Math.min(20, Math.floor(r.score / 5)))
    scoreBuckets[i] += r.n
  }
  return {
    best: by.get('best') ?? 0,
    good: by.get('good') ?? 0,
    weak: by.get('weak') ?? 0,
    parked: by.get('parked') ?? 0,
    unverified: unverifiedRow?.n ?? 0,
    bestInQueue: bestRow?.n ?? 0,
    scoreBuckets,
  }
}

export async function getFunnelStats(): Promise<ProspectFunnelStats> {
  const rows = await db
    .select({ status: schema.prospect.status, n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .groupBy(schema.prospect.status)
  const by = new Map(rows.map((r) => [r.status, r.n]))
  const sum = (statuses: string[]) => statuses.reduce((acc, s) => acc + (by.get(s) ?? 0), 0)
  // Funnel stages are cumulative-forward: a converted prospect still counts
  // as having been discovered/enriched/contacted.
  const converted = sum(['converted'])
  const callList = sum(['call_list']) + converted
  const engaged = sum(['engaged']) + callList
  const contacted = sum(['contacted', 'not_interested', 'suppressed']) + engaged
  const enriched = sum(['enriched', 'queued']) + contacted
  const discovered = sum(['discovered', 'enriching', 'disqualified']) + enriched
  // Hygiene (P-03): a resting row is still a discovered practice; a merged
  // one is counted once, under its survivor.
  const dormant = sum(['dormant'])
  const merged = sum(['merged'])
  // The chains set aside (P-04) — their own chip, hidden by default.
  const [chainRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(and(eq(schema.prospect.status, 'disqualified'), eq(schema.prospect.suppressedReason, 'chain')))
  // Junk grader submissions set aside by the sweep were never a practice
  // anybody discovered — they leave the funnel's first number.
  const [junkRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(and(eq(schema.prospect.status, 'disqualified'), eq(schema.prospect.suppressedReason, GRADER_JUNK_REASON)))
  const junk = junkRow?.n ?? 0
  return {
    discovered: Math.max(0, discovered + dormant - junk),
    enriched,
    contacted,
    engaged,
    callList,
    converted,
    dormant,
    merged,
    chains: chainRow?.n ?? 0,
  }
}

/** The statuses a hot / warm count never includes: unscored rows, a
 *  practice set aside (retired, closed, a chain), one that asked never to
 *  hear from us, a merged shell. `getBandCounts` and the territory
 *  coverage read the same list (fix pass, J.1); a resting row is counted
 *  by the coverage under the status it rested from. */
export const BAND_COUNT_EXCLUDED_STATUSES = ['discovered', 'enriching', 'disqualified', 'suppressed', 'merged'] as const

/** Live-pool score-band counts (enriched-and-later prospects) — grounds the
 *  copilot's "how many hot prospects" answers. Excludes discovered/enriching
 *  (unscored) and terminal statuses. */
export async function getBandCounts(): Promise<Record<string, number>> {
  const rows = await db
    .select({ band: schema.prospect.scoreBand, n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(
      and(
        isNotNull(schema.prospect.scoreBand),
        notInArray(schema.prospect.status, [...BAND_COUNT_EXCLUDED_STATUSES, 'dormant']),
      ),
    )
    .groupBy(schema.prospect.scoreBand)
  const out: Record<string, number> = { hot: 0, warm: 0, cool: 0, low: 0 }
  for (const r of rows) if (r.band) out[r.band] = r.n
  return out
}

const LOST_STATUSES = ['not_interested', 'suppressed'] as const

/**
 * Win/loss pipeline report over a trailing window — the numbers behind the
 * pipeline panel and the learning loop. "Won" = converted; "lost" =
 * not-interested or suppressed. Segments come from each decided prospect's
 * most-recent enrollment; touches-to-win from the won prospects' send logs.
 * Capped at 5,000 decided prospects (far above beta volume; logged nowhere
 * because the pipeline is operator-facing and the cap can't be silently
 * misleading at this scale).
 */
export async function getWinLossReport(opts?: {
  windowDays?: number
  now?: Date
}): Promise<WinLossReport> {
  const windowDays = opts?.windowDays ?? 90
  const now = opts?.now ?? new Date()
  const since = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000)

  const decided = await db
    .select({
      id: schema.prospect.id,
      status: schema.prospect.status,
      lostReason: schema.prospect.lostReason,
    })
    .from(schema.prospect)
    .where(
      and(
        inArray(schema.prospect.status, ['converted', ...LOST_STATUSES]),
        isNotNull(schema.prospect.outcomeAt),
        sql`${schema.prospect.outcomeAt} >= ${since}`,
      ),
    )
    .limit(5000)

  const wonRows = decided.filter((r) => r.status === 'converted')
  const lostRows = decided.filter((r) => r.status !== 'converted')
  const won = wonRows.length
  const lost = lostRows.length
  const winRatePct = won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null

  // Loss-reason breakdown.
  const reasonCounts = new Map<string, number>()
  for (const r of lostRows) {
    const key = r.lostReason ?? 'other'
    reasonCounts.set(key, (reasonCounts.get(key) ?? 0) + 1)
  }
  const validReasons = new Set(Object.keys(LOSS_REASON_LABELS))
  const lossReasons = Array.from(reasonCounts.entries())
    .map(([reason, count]) => {
      const r = (validReasons.has(reason) ? reason : 'other') as ProspectLossReason
      return { reason: r, label: LOSS_REASON_LABELS[r], count }
    })
    .sort((a, b) => b.count - a.count)

  // Segment attribution: the most-recent enrollment's sequence segment per
  // decided prospect.
  const decidedIds = decided.map((r) => r.id)
  const segmentByProspect = new Map<string, OutreachSegment | 'unsegmented'>()
  if (decidedIds.length > 0) {
    const enrollments = await db
      .select({
        prospectId: schema.outreachEnrollment.prospectId,
        segment: schema.outreachSequence.segment,
        enrolledAt: schema.outreachEnrollment.enrolledAt,
      })
      .from(schema.outreachEnrollment)
      .innerJoin(
        schema.outreachSequence,
        eq(schema.outreachEnrollment.sequenceId, schema.outreachSequence.id),
      )
      .where(inArray(schema.outreachEnrollment.prospectId, decidedIds))
      .orderBy(asc(schema.outreachEnrollment.enrolledAt))
    // asc order → the last write per prospect wins (most recent enrollment).
    for (const e of enrollments) {
      const seg = (e.segment ?? 'unsegmented') as OutreachSegment | 'unsegmented'
      segmentByProspect.set(e.prospectId, seg)
    }
  }
  const segAgg = new Map<string, { won: number; lost: number }>()
  for (const r of decided) {
    const seg = segmentByProspect.get(r.id) ?? 'unsegmented'
    const entry = segAgg.get(seg) ?? { won: 0, lost: 0 }
    if (r.status === 'converted') entry.won++
    else entry.lost++
    segAgg.set(seg, entry)
  }
  const segments = Array.from(segAgg.entries())
    .map(([seg, v]) => {
      const total = v.won + v.lost
      return {
        segment: seg as OutreachSegment | 'unsegmented',
        label: seg === 'unsegmented' ? 'Unsegmented' : SEGMENT_LABELS[seg as OutreachSegment],
        won: v.won,
        lost: v.lost,
        winRatePct: total > 0 ? Math.round((v.won / total) * 100) : null,
      }
    })
    .sort((a, b) => b.won + b.lost - (a.won + a.lost))

  // Average outreach touches before a win.
  let avgTouchesToWin: number | null = null
  if (wonRows.length > 0) {
    const wonIds = wonRows.map((r) => r.id)
    const [touchRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.outreachTouchLog)
      .where(inArray(schema.outreachTouchLog.prospectId, wonIds))
    const totalTouches = touchRow?.n ?? 0
    avgTouchesToWin = totalTouches > 0 ? Math.round((totalTouches / wonRows.length) * 10) / 10 : null
  }

  return { windowDays, won, lost, winRatePct, lossReasons, segments, avgTouchesToWin }
}

export async function getDiscoveryProgress(): Promise<
  Array<{ state: string; pending: number; done: number; error: number; imported: number }>
> {
  const rows = await db
    .select({
      state: schema.prospectDiscoveryTask.state,
      status: schema.prospectDiscoveryTask.status,
      n: sql<number>`count(*)::int`,
      imported: sql<number>`coalesce(sum(${schema.prospectDiscoveryTask.imported}), 0)::int`,
    })
    .from(schema.prospectDiscoveryTask)
    .groupBy(schema.prospectDiscoveryTask.state, schema.prospectDiscoveryTask.status)
  const byState = new Map<
    string,
    { state: string; pending: number; done: number; error: number; imported: number }
  >()
  for (const r of rows) {
    const entry =
      byState.get(r.state) ?? { state: r.state, pending: 0, done: 0, error: 0, imported: 0 }
    if (r.status === 'done') entry.done += r.n
    else if (r.status === 'error') entry.error += r.n
    else entry.pending += r.n
    entry.imported += r.imported
    byState.set(r.state, entry)
  }
  return Array.from(byState.values()).sort((a, b) => a.state.localeCompare(b.state))
}

/**
 * Territory coverage — one row per US state that has any prospect or discovery
 * task, merging prospect status/band counts with discovery-grid progress. The
 * map view + focus mode read this. Pure ranking/gap logic lives in
 * lib/prospect-territory.ts.
 */
export async function getTerritoryCoverage(
  enabledStates: string[],
): Promise<import('@/lib/types/prospecting').TerritoryRow[]> {
  const enabled = new Set(enabledStates)

  // A resting row (P-03) is still the practice it was — it was contacted,
  // that is why it could rest — so it is counted where it came from, never
  // as an unworked row (a territory does not become "10% worked" as its
  // contacted rows rest). A DISQUALIFIED row (retired, closed, a chain the
  // sweep set aside) is not a prospect in the territory at all (P-04 fix
  // pass): it leaves the total, and never reads as hot or warm.
  const statusRows = (
    await db
      .select({
        state: schema.prospect.state,
        status: schema.prospect.status,
        dormantFromStatus: schema.prospect.dormantFromStatus,
        band: schema.prospect.scoreBand,
        n: sql<number>`count(*)::int`,
      })
      .from(schema.prospect)
      .where(and(isNotNull(schema.prospect.state), notInArray(schema.prospect.status, ['merged', 'disqualified'])))
      .groupBy(schema.prospect.state, schema.prospect.status, schema.prospect.dormantFromStatus, schema.prospect.scoreBand)
  ).map((r) => ({ ...r, status: r.status === 'dormant' ? wakeStatus(r.dormantFromStatus) : r.status }))

  const progress = await getDiscoveryProgress()
  const progressByState = new Map(progress.map((p) => [p.state, p]))

  type Acc = {
    total: number
    enriched: number
    contacted: number
    callList: number
    won: number
    hot: number
    warm: number
  }
  const byState = new Map<string, Acc>()
  const ENRICHED_PLUS = new Set([
    'enriched', 'queued', 'contacted', 'engaged', 'call_list', 'converted',
    'not_interested', 'suppressed',
  ])
  const CONTACTED_PLUS = new Set([
    'contacted', 'engaged', 'call_list', 'converted', 'not_interested', 'suppressed',
  ])
  for (const r of statusRows) {
    if (!r.state) continue
    const a =
      byState.get(r.state) ??
      { total: 0, enriched: 0, contacted: 0, callList: 0, won: 0, hot: 0, warm: 0 }
    a.total += r.n
    if (ENRICHED_PLUS.has(r.status)) a.enriched += r.n
    if (CONTACTED_PLUS.has(r.status)) a.contacted += r.n
    if (r.status === 'call_list') a.callList += r.n
    if (r.status === 'converted') a.won += r.n
    const bandCounts = !(BAND_COUNT_EXCLUDED_STATUSES as readonly string[]).includes(r.status)
    if (bandCounts && r.band === 'hot') a.hot += r.n
    if (bandCounts && r.band === 'warm') a.warm += r.n
    byState.set(r.state, a)
  }

  // Union of states with prospects OR discovery tasks.
  const allStates = new Set<string>([
    ...Array.from(byState.keys()),
    ...Array.from(progressByState.keys()),
  ])
  const { US_STATE_NAMES } = await import('@/lib/types/us-geo')
  const rows: import('@/lib/types/prospecting').TerritoryRow[] = []
  for (const state of Array.from(allStates)) {
    const a =
      byState.get(state) ??
      { total: 0, enriched: 0, contacted: 0, callList: 0, won: 0, hot: 0, warm: 0 }
    const prog = progressByState.get(state)
    rows.push({
      state,
      stateName: (US_STATE_NAMES as Record<string, string>)[state] ?? state,
      enabled: enabled.has(state),
      total: a.total,
      enriched: a.enriched,
      contacted: a.contacted,
      callList: a.callList,
      won: a.won,
      hot: a.hot,
      warm: a.warm,
      tasksPending: prog?.pending ?? 0,
      imported: prog?.imported ?? 0,
      workedPct: a.total > 0 ? Math.round((a.enriched / a.total) * 100) : 0,
      convertPct: a.contacted > 0 ? Math.round((a.won / a.contacted) * 100) : null,
    })
  }
  return rows
}

export interface ProspectDetail {
  prospect: typeof schema.prospect.$inferSelect
  contacts: import('./prospect-contacts').ProspectContactRow[]
  touches: Array<{
    id: string
    stepNumber: number
    subject: string
    channel: string
    status: string
    sentAt: Date
  }>
  events: Array<{ type: string; occurredAt: Date }>
  calls: Array<{ outcome: string; note: string | null; createdAt: Date; callerId: string | null }>
  /** The cold caller working this practice right now (P-02), if any. */
  assignedCaller: { id: string; name: string; assignedAt: Date | null } | null
  /** Hygiene (P-03): the survivor a merged row went into. */
  mergedInto: { id: string; name: string } | null
  /** Hygiene (P-03): rows the matcher thinks are this practice. */
  duplicates: DuplicateCandidate[]
}

/** Everything the drawer shows: the row + outreach history + call log. */
export async function getProspectDetail(prospectId: string): Promise<ProspectDetail | null> {
  const [row] = await db
    .select()
    .from(schema.prospect)
    .where(eq(schema.prospect.id, prospectId))
    .limit(1)
  if (!row) return null
  const touches = await db
    .select({
      id: schema.outreachTouchLog.id,
      stepNumber: schema.outreachTouchLog.stepNumber,
      subject: schema.outreachTouchLog.subject,
      channel: schema.outreachTouchLog.channel,
      status: schema.outreachTouchLog.status,
      sentAt: schema.outreachTouchLog.sentAt,
    })
    .from(schema.outreachTouchLog)
    .where(eq(schema.outreachTouchLog.prospectId, prospectId))
    .orderBy(desc(schema.outreachTouchLog.sentAt))
    .limit(20)
  const events = await db
    .select({ type: schema.outreachEvent.type, occurredAt: schema.outreachEvent.occurredAt })
    .from(schema.outreachEvent)
    .where(eq(schema.outreachEvent.prospectId, prospectId))
    .orderBy(desc(schema.outreachEvent.occurredAt))
    .limit(30)
  const calls = await db
    .select({
      outcome: schema.prospectCallLog.outcome,
      note: schema.prospectCallLog.note,
      createdAt: schema.prospectCallLog.createdAt,
      callerId: schema.prospectCallLog.callerId,
    })
    .from(schema.prospectCallLog)
    .where(eq(schema.prospectCallLog.prospectId, prospectId))
    .orderBy(desc(schema.prospectCallLog.createdAt))
    .limit(20)
  const { listProspectContacts } = await import('./prospect-contacts')
  const contacts = await listProspectContacts(prospectId)
  let assignedCaller: ProspectDetail['assignedCaller'] = null
  if (row.assignedCallerId) {
    const [c] = await db
      .select({ id: schema.prospectCaller.id, name: schema.prospectCaller.name })
      .from(schema.prospectCaller)
      .where(eq(schema.prospectCaller.id, row.assignedCallerId))
      .limit(1)
    if (c) assignedCaller = { id: c.id, name: c.name, assignedAt: row.assignedAt ?? null }
  }
  let mergedInto: { id: string; name: string } | null = null
  if (row.status === 'merged' && row.mergedIntoProspectId) {
    const [s] = await db
      .select({ id: schema.prospect.id, name: schema.prospect.name })
      .from(schema.prospect)
      .where(eq(schema.prospect.id, row.mergedIntoProspectId))
      .limit(1)
    mergedInto = s ?? null
  }
  let duplicates: DuplicateCandidate[] = []
  if (row.status !== 'merged') {
    const { findDuplicateCandidates } = await import('./prospect-dedupe')
    duplicates = await findDuplicateCandidates(prospectId).catch(() => [])
  }
  return {
    prospect: row,
    contacts,
    touches,
    events,
    calls: calls.map((c) => ({ ...c, callerId: c.callerId ?? null })),
    assignedCaller,
    mergedInto,
    duplicates,
  }
}

// ── Mutations (platform admin actions) ─────────────────────────────────────

export async function suppressProspect(
  inputProspectId: string,
  reason: string,
): Promise<void> {
  // "Never again" is the practice's word: a merged duplicate's survivor
  // takes it, and the folded row is never flipped (P-03).
  const prospectId = await survivorOf(inputProspectId)
  const [row] = await db
    .select({ email: schema.prospect.email })
    .from(schema.prospect)
    .where(eq(schema.prospect.id, prospectId))
    .limit(1)
  await db
    .update(schema.prospect)
    .set({
      status: 'suppressed',
      suppressedReason: reason,
      suppressedAt: new Date(),
      outcomeAt: new Date(),
      lostReason: lossReasonForSuppression(reason),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.prospect.id, prospectId), ne(schema.prospect.status, 'merged')))
  // A suppressed row is no caller's to dial (P-02): free the slot now.
  await releaseCallerSlot(prospectId)
  if (row?.email) {
    await db
      .insert(schema.prospectSuppression)
      .values({
        id: newId('psup'),
        email: row.email.toLowerCase(),
        domain: row.email.split('@')[1]?.toLowerCase() ?? null,
        reason: 'manual',
        prospectId,
      })
      .onConflictDoNothing()
  }
  // A live enrollment (if any) stops with the prospect.
  await db
    .update(schema.outreachEnrollment)
    .set({ status: 'stopped_manual', stoppedAt: new Date(), stopReason: reason })
    .where(
      and(
        eq(schema.outreachEnrollment.prospectId, prospectId),
        inArray(schema.outreachEnrollment.status, ['active', 'paused_ooo']),
      ),
    )
}

export interface HuntStats {
  sinceIso: string
  sent24h: number
  dryRun24h: number
  opens24h: number
  clicks24h: number
  replies24h: number
  newCallList24h: number
  autoEnrolledToday: number
  hottest: Array<{
    id: string
    name: string
    status: string
    intentSignal: string | null
    intentSummary: string | null
    intentAt: Date | null
  }>
}

/** Last-24h hunt activity for the cockpit panel + the daily digest. */
export async function getHuntStats(opts?: { now?: Date }): Promise<HuntStats> {
  const now = opts?.now ?? new Date()
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  const touchRows = await db
    .select({ channel: schema.outreachTouchLog.channel, n: sql<number>`count(*)::int` })
    .from(schema.outreachTouchLog)
    .where(sql`${schema.outreachTouchLog.sentAt} >= ${since}`)
    .groupBy(schema.outreachTouchLog.channel)
  const sent24h = touchRows
    .filter((r) => r.channel === 'resend' || r.channel === 'gmail')
    .reduce((a, r) => a + r.n, 0)
  const dryRun24h = touchRows.filter((r) => r.channel === 'dry_run').reduce((a, r) => a + r.n, 0)

  const eventRows = await db
    .select({ type: schema.outreachEvent.type, n: sql<number>`count(*)::int` })
    .from(schema.outreachEvent)
    .where(sql`${schema.outreachEvent.occurredAt} >= ${since}`)
    .groupBy(schema.outreachEvent.type)
  const ev = (t: string) => eventRows.find((r) => r.type === t)?.n ?? 0

  const [callListRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(
      and(
        eq(schema.prospect.status, 'call_list'),
        sql`${schema.prospect.intentAt} >= ${since}`,
      ),
    )

  const autoEnrolledToday = await getProspectingCounter(counterDay(now), 'auto_enroll')

  const hottest = await db
    .select({
      id: schema.prospect.id,
      name: schema.prospect.name,
      status: schema.prospect.status,
      intentSignal: schema.prospect.intentSignal,
      intentSummary: schema.prospect.intentSummary,
      intentAt: schema.prospect.intentAt,
    })
    .from(schema.prospect)
    .where(inArray(schema.prospect.status, ['call_list', 'engaged']))
    // call_list first (a reply beats an open), then freshest intent.
    .orderBy(
      sql`CASE WHEN ${schema.prospect.status} = 'call_list' THEN 0 ELSE 1 END`,
      desc(schema.prospect.intentAt),
    )
    .limit(3)

  return {
    sinceIso: since.toISOString(),
    sent24h,
    dryRun24h,
    opens24h: ev('open'),
    clicks24h: ev('click'),
    replies24h: ev('reply'),
    newCallList24h: callListRow?.n ?? 0,
    autoEnrolledToday,
    hottest,
  }
}

/** Latest call outcome per prospect, batched — one DISTINCT ON query instead
 *  of a per-row lookup (the call list alone can be 200 rows). */
async function latestCallOutcomes(prospectIds: string[]): Promise<Map<string, string>> {
  if (prospectIds.length === 0) return new Map()
  const rows = await db
    .selectDistinctOn([schema.prospectCallLog.prospectId], {
      prospectId: schema.prospectCallLog.prospectId,
      outcome: schema.prospectCallLog.outcome,
    })
    .from(schema.prospectCallLog)
    .where(inArray(schema.prospectCallLog.prospectId, prospectIds))
    .orderBy(schema.prospectCallLog.prospectId, desc(schema.prospectCallLog.createdAt))
  return new Map(rows.map((r) => [r.prospectId, r.outcome]))
}

export interface CallListRow {
  id: string
  name: string
  city: string | null
  state: string | null
  phone: string | null
  email: string | null
  authorizedOfficialName: string | null
  intentSignal: string | null
  intentAt: Date | null
  intentSummary: string | null
  talkingPoints: string[]
  replyDraft: string | null
  opportunityScore: number | null
  scoreBand: string | null
  lastCallOutcome: string | null
  // Verification (P-01) — the card refuses a bad number as the dial target.
  phoneStatus: ProspectPhoneStatus | null
  phoneLineType: ProspectPhoneLineType | null
  qualityScore: number | null
  qualityBand: ProspectQualityBand | null
  qualityReasons: string[]
  /** A cold caller still holding the row (P-02) — a hand-raiser stays on
   *  THIS list whoever holds it (the reply came in after the claim; the
   *  release hook frees it, this flags the straggler), so the owner never
   *  loses sight of a hot reply. Null when nobody holds it. */
  assignedCallerId: string | null
  assignedCallerName: string | null
}

/** How many hand-raisers the call list shows, and how far past that it
 *  reads so junk dropped at read time never leaves the page short. */
const CALL_LIST_LIMIT = 200
const CALL_LIST_OVERFETCH = 5

/** The owner's call list — intent-signaled prospects, freshest signal
 *  first. Hand-raisers BYPASS the quality floor (they asked for us); a
 *  disconnected number still never becomes the dial target — the card
 *  says so instead. A row a caller holds is NOT hidden here (unlike the
 *  dial queues): a hand went up, the owner sees it, flagged "with <caller>".
 *
 *  NEVER A JUNK GRADER ROW. The public grader is a form robots post random
 *  strings to; the form now refuses them and the junk sweep sets aside the
 *  ones already in (`lib/services/grader-junk-sweep.ts`), but this read
 *  does not wait for either — it over-fetches and drops them by the same
 *  one definition (`isJunkGraderProspect`), so a real hand-raiser is never
 *  buried under two hundred of them, not even for the half hour before the
 *  sweep's next tick. Same two halves as the sweep: junk by shape AND
 *  nothing real behind it — a row whose grade run found a Google listing
 *  (a real practice that mistyped its state) keeps its seat. */
export async function getCallList(): Promise<CallListRow[]> {
  const fetched = await db
    .select()
    .from(schema.prospect)
    .where(eq(schema.prospect.status, 'call_list'))
    .orderBy(desc(schema.prospect.intentAt))
    .limit(CALL_LIST_LIMIT * CALL_LIST_OVERFETCH)
  const junkShaped = fetched.filter(isJunkGraderProspect).map((r) => r.id)
  const found = await prospectsAGradeRunFound(junkShaped)
  const drop = new Set(junkShaped.filter((id) => !found.has(id)))
  const rows = fetched.filter((r) => !drop.has(r.id)).slice(0, CALL_LIST_LIMIT)
  const lastCalls = await latestCallOutcomes(rows.map((r) => r.id))
  const callerIds = Array.from(new Set(rows.map((r) => r.assignedCallerId).filter((id): id is string => Boolean(id))))
  const callerNames = new Map<string, string>()
  if (callerIds.length > 0) {
    const callers = await db
      .select({ id: schema.prospectCaller.id, name: schema.prospectCaller.name })
      .from(schema.prospectCaller)
      .where(inArray(schema.prospectCaller.id, callerIds))
    for (const c of callers) callerNames.set(c.id, c.name)
  }
  const out: CallListRow[] = []
  for (const p of rows) {
    out.push({
      id: p.id,
      name: p.name,
      city: p.city,
      state: p.state,
      phone: p.phone,
      email: p.email,
      authorizedOfficialName: p.authorizedOfficialName,
      intentSignal: p.intentSignal,
      intentAt: p.intentAt,
      intentSummary: p.intentSummary,
      talkingPoints: Array.isArray(p.talkingPoints) ? (p.talkingPoints as string[]) : [],
      replyDraft: p.replyDraft ?? null,
      opportunityScore: p.opportunityScore,
      scoreBand: p.scoreBand,
      lastCallOutcome: lastCalls.get(p.id) ?? null,
      phoneStatus: (p.phoneStatus as ProspectPhoneStatus | null) ?? null,
      phoneLineType: (p.phoneLineType as ProspectPhoneLineType | null) ?? null,
      qualityScore: p.qualityScore,
      qualityBand: (p.qualityBand as ProspectQualityBand | null) ?? null,
      qualityReasons: Array.isArray(p.qualityReasons) ? (p.qualityReasons as string[]) : [],
      assignedCallerId: p.assignedCallerId ?? null,
      assignedCallerName: p.assignedCallerId ? (callerNames.get(p.assignedCallerId) ?? 'a caller') : null,
    })
  }
  return out
}

export interface PhoneQueueRow {
  id: string
  name: string
  city: string | null
  state: string | null
  phone: string | null
  authorizedOfficialName: string | null
  opportunityScore: number | null
  scoreBand: string | null
  reviewCount: number | null
  googleRatingTenths: number | null
  websiteUrl: string | null
  reasons: string[] // why they're worth the call (scoreReasons)
  phoneStatus: ProspectPhoneStatus | null
  phoneLineType: ProspectPhoneLineType | null
  qualityScore: number | null
  qualityBand: ProspectQualityBand | null
}

/**
 * The phone queue — enriched, high-value prospects with NO deliverable email
 * (no website, contact form only, or every crawled address failed MX). The
 * hottest segment (no-website practices) is un-emailable by construction, so
 * instead of letting them rot they surface here as a call-first list with the
 * reasons they scored. prospect.email is null precisely because the contact
 * sync found nothing sendable, so that's the gate.
 *
 * THE QUALITY FLOOR (P-01): only prospects at or above
 * `config.qualityFloor` with a number nobody has marked bad. Sorted by
 * opportunity WITHIN the floor — the two scores are never blended.
 */
export async function getPhoneQueue(limit = 100, opts?: { floor?: number }): Promise<PhoneQueueRow[]> {
  const floor = opts?.floor ?? (await getProspectingConfig()).qualityFloor
  const rows = await db
    .select()
    .from(schema.prospect)
    .where(
      and(
        eq(schema.prospect.status, 'enriched'),
        isNull(schema.prospect.email),
        isNotNull(schema.prospect.phone),
        inArray(schema.prospect.scoreBand, ['hot', 'warm']),
        servableAboveFloor(floor),
        phoneOk(),
        notAssignedToCaller(),
      ),
    )
    .orderBy(desc(schema.prospect.opportunityScore), desc(schema.prospect.enrichedAt))
    .limit(limit)
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    city: p.city,
    state: p.state,
    phone: p.phone,
    authorizedOfficialName: p.authorizedOfficialName,
    opportunityScore: p.opportunityScore,
    scoreBand: p.scoreBand,
    reviewCount: p.reviewCount,
    googleRatingTenths: p.googleRatingTenths,
    websiteUrl: p.websiteUrl,
    reasons: Array.isArray(p.scoreReasons) ? (p.scoreReasons as string[]).slice(0, 4) : [],
    phoneStatus: (p.phoneStatus as ProspectPhoneStatus | null) ?? null,
    phoneLineType: (p.phoneLineType as ProspectPhoneLineType | null) ?? null,
    qualityScore: p.qualityScore,
    qualityBand: (p.qualityBand as ProspectQualityBand | null) ?? null,
  }))
}

export interface DueFollowUpRow {
  id: string
  name: string
  phone: string | null
  phoneStatus: ProspectPhoneStatus | null
  email: string | null
  reason: string | null
  nextFollowUpAt: Date
  status: string
  intentSummary: string | null
}

/**
 * Prospects whose scheduled follow-up is now due — a callback promised, a
 * voicemail to circle back on. Excludes terminal states so a converted/dead
 * prospect never nags, and (P-01) a number a call or a check marked bad —
 * follow-ups bypass the floor, never a dead number. Freshest-due first
 * (most overdue at the top).
 */
export async function getDueFollowUps(opts?: { now?: Date; limit?: number }): Promise<DueFollowUpRow[]> {
  const now = opts?.now ?? new Date()
  const rows = await db
    .select()
    .from(schema.prospect)
    .where(
      and(
        isNotNull(schema.prospect.nextFollowUpAt),
        sql`${schema.prospect.nextFollowUpAt} <= ${now}`,
        inArray(schema.prospect.status, ['contacted', 'engaged', 'call_list', 'enriched', 'queued']),
        phoneOk(),
        notAssignedToCaller(),
      ),
    )
    .orderBy(asc(schema.prospect.nextFollowUpAt))
    .limit(opts?.limit ?? 50)
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    phone: p.phone,
    phoneStatus: (p.phoneStatus as ProspectPhoneStatus | null) ?? null,
    email: p.email,
    reason: p.followUpReason,
    nextFollowUpAt: p.nextFollowUpAt as Date,
    status: p.status,
    intentSummary: p.intentSummary,
  }))
}

// ── Call Mode (the dial-session queue) ──────────────────────────────────────

export type CallQueueSource = 'hand_raiser' | 'follow_up' | 'phone_first' | 'verified'

export interface CallQueueItem {
  id: string
  name: string
  city: string | null
  state: string | null
  /** Digits-only; never null — no phone, no place in the dial queue. */
  phone: string
  timezone: string | null
  authorizedOfficialName: string | null
  scoreBand: string | null
  reviewCount: number | null
  googleRatingTenths: number | null
  websiteUrl: string | null
  intentSignal: string | null
  intentSummary: string | null
  talkingPoints: string[]
  followUpReason: string | null
  lastCallOutcome: string | null
  /** Which bucket put them in the queue (shown as a chip on the call card). */
  source: CallQueueSource
  /** Warm signals — email opens/clicks, the "this isn't really cold" counter. */
  opens: number
  clicks: number
  /** How callable their front desk is right now (prospect-local time). */
  callWindow: CallWindow
  // Verification (P-01) — shown beside the number; the cockpit refuses a
  // bad one as the dial target.
  phoneStatus: ProspectPhoneStatus | null
  phoneLineType: ProspectPhoneLineType | null
  qualityScore: number | null
  qualityBand: ProspectQualityBand | null
}

/**
 * The Call Mode queue — everyone worth dialing right now, in the order that
 * maximizes momentum for someone who hates cold calls: hand-raisers first
 * (they replied — warmest, easiest), then promised follow-ups now due, then
 * the hot phone-first pool (no deliverable email, so the phone is the only
 * door), then THE VERIFIED POOL — every other practice at or above the
 * floor, the same well the cold callers draw from. Deduped across buckets,
 * phone-required, capped so a session always looks finishable.
 *
 * THE QUALITY FLOOR (P-01): the phone-first pool and the verified pool
 * serve only prospects at or above `config.qualityFloor`. Hand-raisers and
 * promised follow-ups bypass the floor (a human asked, or a human
 * promised) — but NO bucket ever dials a number marked invalid /
 * disconnected / wrong.
 */
export async function getCallQueue(opts?: { now?: Date; limit?: number; floor?: number }): Promise<CallQueueItem[]> {
  const now = opts?.now ?? new Date()
  const limit = opts?.limit ?? 25
  const floor = opts?.floor ?? (await getProspectingConfig()).qualityFloor
  const seen = new Set<string>()
  const picked: Array<{ p: typeof schema.prospect.$inferSelect; source: CallQueueSource }> = []

  // Earlier buckets are warmer; each later bucket fills whatever room is left.
  const take = (rows: Array<typeof schema.prospect.$inferSelect>, source: CallQueueSource) => {
    for (const p of rows) {
      if (picked.length >= limit) return
      if (!p.phone || seen.has(p.id)) continue
      seen.add(p.id)
      picked.push({ p, source })
    }
  }

  // 1. Hand-raisers — replied/asked/booked-intent; freshest signal first.
  take(
    await db
      .select()
      .from(schema.prospect)
      .where(
        and(eq(schema.prospect.status, 'call_list'), isNotNull(schema.prospect.phone), phoneOk(), notAssignedToCaller()),
      )
      .orderBy(desc(schema.prospect.intentAt))
      .limit(limit),
    'hand_raiser',
  )
  // 2. Follow-ups now due — a callback you promised; most overdue first.
  take(
    await db
      .select()
      .from(schema.prospect)
      .where(
        and(
          isNotNull(schema.prospect.nextFollowUpAt),
          sql`${schema.prospect.nextFollowUpAt} <= ${now}`,
          isNotNull(schema.prospect.phone),
          inArray(schema.prospect.status, ['contacted', 'engaged', 'call_list', 'enriched', 'queued']),
          phoneOk(),
          notAssignedToCaller(),
        ),
      )
      .orderBy(asc(schema.prospect.nextFollowUpAt))
      .limit(limit),
    'follow_up',
  )
  // 3. Phone-first — hot/warm, un-emailable; the phone is the only door.
  take(
    await db
      .select()
      .from(schema.prospect)
      .where(
        and(
          eq(schema.prospect.status, 'enriched'),
          isNull(schema.prospect.email),
          isNotNull(schema.prospect.phone),
          inArray(schema.prospect.scoreBand, ['hot', 'warm']),
          servableAboveFloor(floor),
          phoneOk(),
          notAssignedToCaller(),
        ),
      )
      .orderBy(desc(schema.prospect.opportunityScore), desc(schema.prospect.enrichedAt))
      .limit(limit),
    'phone_first',
  )
  // 4. The verified pool — every other practice that has cleared the bar,
  //    whatever its opportunity band and whether or not it has an email.
  //    Bucket 3 is deliberately narrow (hot or warm, and un-emailable), and
  //    on its own it left Call Mode reading "nobody to call" with a
  //    thousand practices in the engine. This is THE pool a cold caller's
  //    fill claims from (`callerPoolWhere` — at or above the floor, a number
  //    nobody has marked bad, never a hand-raiser or a promised follow-up,
  //    never a row a caller holds), best quality first, so the owner dials
  //    from the same well the callers do and never the same practice.
  //    It takes RESTING practices too (2026-12-21): nobody has touched them
  //    in 90 days, which is what a cold call is for; logging an outcome
  //    wakes one (`logCallOutcome`).
  if (picked.length < limit) {
    const { callerPoolWhere } = await import('./prospect-callers')
    take(
      await db
        .select()
        .from(schema.prospect)
        .where(callerPoolWhere(floor, [], now))
        .orderBy(
          sql`${schema.prospect.qualityScore} DESC NULLS LAST`,
          sql`${schema.prospect.opportunityScore} DESC NULLS LAST`,
          asc(schema.prospect.createdAt),
        )
        .limit(limit),
      'verified',
    )
  }

  if (picked.length === 0) return []
  const ids = picked.map((x) => x.p.id)

  // Warm signals in one grouped query — opens/clicks on our outreach emails.
  const events = await db
    .select({
      prospectId: schema.outreachEvent.prospectId,
      type: schema.outreachEvent.type,
      n: sql<number>`count(*)::int`,
    })
    .from(schema.outreachEvent)
    .where(and(inArray(schema.outreachEvent.prospectId, ids), inArray(schema.outreachEvent.type, ['open', 'click'])))
    .groupBy(schema.outreachEvent.prospectId, schema.outreachEvent.type)
  const warm = new Map<string, { opens: number; clicks: number }>()
  for (const e of events) {
    const w = warm.get(e.prospectId) ?? { opens: 0, clicks: 0 }
    if (e.type === 'open') w.opens = e.n
    else w.clicks = e.n
    warm.set(e.prospectId, w)
  }

  const lastCalls = await latestCallOutcomes(ids)
  const out: CallQueueItem[] = []
  for (const { p, source } of picked) {
    out.push({
      id: p.id,
      name: p.name,
      city: p.city,
      state: p.state,
      phone: p.phone as string,
      timezone: p.timezone,
      authorizedOfficialName: p.authorizedOfficialName,
      scoreBand: p.scoreBand,
      reviewCount: p.reviewCount,
      googleRatingTenths: p.googleRatingTenths,
      websiteUrl: p.websiteUrl,
      intentSignal: p.intentSignal,
      intentSummary: p.intentSummary,
      talkingPoints: Array.isArray(p.talkingPoints) ? (p.talkingPoints as string[]) : [],
      followUpReason: p.followUpReason,
      lastCallOutcome: lastCalls.get(p.id) ?? null,
      source,
      opens: warm.get(p.id)?.opens ?? 0,
      clicks: warm.get(p.id)?.clicks ?? 0,
      callWindow: callWindowScore(p.timezone, now),
      phoneStatus: (p.phoneStatus as ProspectPhoneStatus | null) ?? null,
      phoneLineType: (p.phoneLineType as ProspectPhoneLineType | null) ?? null,
      qualityScore: p.qualityScore,
      qualityBand: (p.qualityBand as ProspectQualityBand | null) ?? null,
    })
  }
  // Within each bucket, dial the answerable ones first — a session that opens
  // with three no-answers (because it's lunch in Arkansas) kills momentum.
  // Array.prototype.sort is stable, so bucket order + intent order survive.
  const SOURCE_RANK: Record<CallQueueSource, number> = { hand_raiser: 0, follow_up: 1, phone_first: 2, verified: 3 }
  out.sort((a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source] || b.callWindow.score - a.callWindow.score)
  return out
}

/** New hot prospects that got enriched in the trailing window — the
 *  "entered overnight" line in the daily briefing. */
export async function getRecentHotArrivals(
  opts?: { now?: Date; sinceHours?: number; limit?: number },
): Promise<{ count: number; arrivals: { id: string; name: string }[] }> {
  const now = opts?.now ?? new Date()
  const since = new Date(now.getTime() - (opts?.sinceHours ?? 24) * 60 * 60 * 1000)
  const where = and(
    eq(schema.prospect.scoreBand, 'hot'),
    eq(schema.prospect.status, 'enriched'),
    sql`${schema.prospect.enrichedAt} >= ${since}`,
  )
  const [countRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.prospect)
    .where(where)
  const arrivals = await db
    .select({ id: schema.prospect.id, name: schema.prospect.name })
    .from(schema.prospect)
    .where(where)
    .orderBy(desc(schema.prospect.opportunityScore))
    .limit(opts?.limit ?? 5)
  return { count: countRow?.n ?? 0, arrivals }
}

/** "Nov 10, 2026" in UTC — the date a caller's verdict was heard. */
function utcDate(d: Date): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(d)
}

/**
 * Record a call outcome. 'not_interested' also retires the prospect (call
 * refusal = same respect as a reply refusal); 'won' leaves status alone —
 * markConverted flips it when the clinic org actually exists.
 *
 * CALLER FEEDBACK IS THE STRONGEST VERIFICATION SIGNAL (P-01). What the
 * owner heard beats every database: `disconnected` and `wrong_number` park
 * the record and take the number out of every dial queue; `closed` (the
 * practice is gone) disqualifies it; any outcome where someone picked up
 * (callback / gatekeeper / demo / won / a polite no) writes the `reach`
 * signal. Two no-answers and a voicemail in a fortnight are normal and
 * change nothing.
 */
export async function logCallOutcome(input: {
  prospectId: string
  outcome: string
  note?: string | null
  calledByUserId?: string | null
  /** Coded loss reason — only meaningful with outcome='not_interested'. */
  lostReason?: string | null
  /** The cold caller who logged it (P-02) — stamped on the log row so the
   *  caller's own numbers and the "you / Dream Create" attempt history read
   *  from one place. Null for the owner's own calls. */
  callerId?: string | null
  /** A chosen follow-up instant (a callback at the time the practice asked
   *  for, in THEIR zone) — honoured only for an outcome that schedules a
   *  follow-up at all; a terminal outcome still clears it. */
  followUpAt?: Date | null
}): Promise<void> {
  const now = new Date()
  // A call with a merged duplicate is a call with its survivor (P-03): the
  // owner's stale Call Mode card dialled the same practice, and the outcome
  // lands on the row that kept the history — a live status is never written
  // onto a merged row (every write below is guarded on it too).
  const prospectId = await survivorOf(input.prospectId)
  await db.insert(schema.prospectCallLog).values({
    id: newId('pcall'),
    prospectId,
    outcome: input.outcome,
    note: input.note ?? null,
    calledByUserId: input.calledByUserId ?? null,
    callerId: input.callerId ?? null,
  })
  // A logged call means the owner has handled the thread — the AI reply
  // draft is stale, clear it. Non-terminal outcomes (callback/voicemail/
  // no-answer) also schedule the next follow-up so the lead never drops;
  // terminal ones clear it.
  const plan = followUpForOutcome(input.outcome, now)
  const followUpAt = plan.at && input.followUpAt && input.followUpAt.getTime() > now.getTime() ? input.followUpAt : plan.at
  // A call outcome is an inbound signal (P-03): a resting row wakes to the
  // status it came from, inside this same write (a no-op on every other row).
  const { wakeSetSql } = await import('./prospect-hygiene')
  await db
    .update(schema.prospect)
    .set({
      ...wakeSetSql(),
      replyDraft: null,
      nextFollowUpAt: followUpAt,
      followUpReason: plan.reason,
      updatedAt: now,
    })
    .where(and(eq(schema.prospect.id, prospectId), ne(schema.prospect.status, 'merged')))
  await applyCallerFeedback(prospectId, input.outcome, now)
  if (input.outcome === 'closed') {
    await stopActiveEnrollments(prospectId, 'call_closed', now)
  }
  if (input.outcome === 'not_interested') {
    await db
      .update(schema.prospect)
      .set({
        status: 'not_interested',
        outcomeAt: new Date(),
        lostReason: input.lostReason ?? 'other',
        updatedAt: new Date(),
      })
      .where(and(eq(schema.prospect.id, prospectId), ne(schema.prospect.status, 'merged')))
    await stopActiveEnrollments(prospectId, 'call_not_interested', now)
  }
  // A no, a closed practice or a dead number leaves no caller anything to
  // dial (P-02): the assignment ends here, whoever logged the call.
  if (['not_interested', 'closed', 'disconnected', 'wrong_number'].includes(input.outcome)) {
    await releaseCallerSlot(prospectId)
  }
}

/**
 * THE ONE STOP for a prospect's live outreach — every active / paused
 * enrollment is stopped with the reason, so a practice a call closed, the
 * verification pass disqualified, or a retired-practice signal parked is
 * never dripped another step. Idempotent: nothing live, nothing changes.
 */
export async function stopActiveEnrollments(prospectId: string, stopReason: string, now = new Date()): Promise<void> {
  await db
    .update(schema.outreachEnrollment)
    .set({ status: 'stopped_manual', stoppedAt: now, stopReason })
    .where(
      and(
        eq(schema.outreachEnrollment.prospectId, prospectId),
        inArray(schema.outreachEnrollment.status, ['active', 'paused_ooo']),
      ),
    )
}

/** The reasons a verification pass pauses a drip with — the prefix the
 *  resume reads, so an out-of-office pause is never mistaken for ours. */
export const VERIFY_PAUSE_PREFIX = 'verify_'

/**
 * THE ONE PAUSE for a prospect's live outreach on a REVERSIBLE park
 * (temporarily closed, a dead or parked website): the enrollment keeps its
 * step and rides the existing pause mechanism (`paused_ooo`, the status
 * every live-enrollment read already honours) with `stop_reason` carrying
 * WHY — and no `next_send_at`, so the out-of-office auto-resume never
 * wakes it; only a verify pass that finds the signal recovered does
 * (resumeVerifyPausedEnrollments). Idempotent.
 */
export async function pauseActiveEnrollments(prospectId: string, reason: string, now = new Date()): Promise<void> {
  const pauseReason = reason.startsWith(VERIFY_PAUSE_PREFIX) ? reason : `${VERIFY_PAUSE_PREFIX}${reason}`
  await db
    .update(schema.outreachEnrollment)
    .set({ status: 'paused_ooo', nextSendAt: null, stoppedAt: now, stopReason: pauseReason })
    .where(
      and(
        eq(schema.outreachEnrollment.prospectId, prospectId),
        inArray(schema.outreachEnrollment.status, ['active', 'paused_ooo']),
      ),
    )
}

/**
 * The other direction: a verify pass that no longer sees a park RESUMES
 * the enrollment this pass paused (and only that one — an out-of-office
 * pause keeps its own clock). The next touch goes out on the next outreach
 * run. Idempotent: nothing paused by us, nothing changes.
 */
export async function resumeVerifyPausedEnrollments(prospectId: string, now = new Date()): Promise<void> {
  await db
    .update(schema.outreachEnrollment)
    .set({ status: 'active', nextSendAt: now, stoppedAt: null, stopReason: null })
    .where(
      and(
        eq(schema.outreachEnrollment.prospectId, prospectId),
        eq(schema.outreachEnrollment.status, 'paused_ooo'),
        ilike(schema.outreachEnrollment.stopReason, `${VERIFY_PAUSE_PREFIX}%`),
      ),
    )
}

/**
 * A park on a retired-practice signal clears the SYSTEM-scheduled
 * follow-up (a no-answer / voicemail / desk-reached nudge), so the
 * follow-up bucket and the briefing never dial a parked practice. A
 * callback a human promised is kept — a person said "call me". Idempotent.
 */
export async function clearSystemFollowUp(prospectId: string, now = new Date()): Promise<void> {
  await db
    .update(schema.prospect)
    .set({ nextFollowUpAt: null, followUpReason: null, updatedAt: now })
    .where(
      and(
        eq(schema.prospect.id, prospectId),
        isNotNull(schema.prospect.nextFollowUpAt),
        inArray(schema.prospect.followUpReason, [...SYSTEM_FOLLOWUP_REASONS]),
      ),
    )
}

/**
 * The verification half of a logged call (P-01). Reads the row, applies
 * what the caller heard to the stored signals, recomputes the quality
 * score from them, writes. A `reach` on a never-verified row only records
 * the signal — it never invents a score for a record the pass has not
 * looked at. Best-effort: a failed read leaves the call log intact.
 */
async function applyCallerFeedback(prospectId: string, outcome: string, now: Date): Promise<void> {
  const isReach = (REACHED_CALL_OUTCOMES as readonly string[]).includes(outcome)
  const isVerdict = outcome === 'disconnected' || outcome === 'wrong_number' || outcome === 'closed'
  if (!isReach && !isVerdict) return
  const [row] = await db
    .select({
      status: schema.prospect.status,
      verification: schema.prospect.verification,
      verifiedAt: schema.prospect.verifiedAt,
      phone: schema.prospect.phone,
      phoneStatus: schema.prospect.phoneStatus,
      phoneLineType: schema.prospect.phoneLineType,
      businessStatus: schema.prospect.businessStatus,
      reviewCount: schema.prospect.reviewCount,
      websiteUrl: schema.prospect.websiteUrl,
    })
    .from(schema.prospect)
    .where(eq(schema.prospect.id, prospectId))
    .limit(1)
  if (!row || row.status === 'merged') return
  const verification = parseVerification(row.verification)
  const checkedAt = now.toISOString()
  const label = CALL_OUTCOME_LABELS[outcome as ProspectCallOutcome] ?? outcome
  const patch: Partial<typeof schema.prospect.$inferInsert> = { updatedAt: now }
  let status = row.status
  let phoneStatus = row.phoneStatus

  // EVERY WRITE TO verification.phone PRESERVES `sources` (fix pass III,
  // W3): the two-source rule's guard — a number a human typed is never
  // replaced — reads the prior signal's sources once the column reads a
  // standing, so a caller's verdict unions 'caller' in exactly as a reach
  // does. The listing's other number (`alt`, V2) and its sentence ride the
  // caller's write too: a human's verdict never costs the row the trace.
  const priorPhoneSources = verification.phone?.sources ?? []
  const callerSources = priorPhoneSources.includes('caller') ? priorPhoneSources : [...priorPhoneSources, 'caller' as const]
  const priorAlt = verification.phone?.alt ?? null
  const withAlt = (detail: string) => ({
    detail: priorAlt ? `${detail}; ${listingAltNote(priorAlt.number)}` : detail,
    ...(priorAlt ? { alt: priorAlt } : {}),
  })

  if (outcome === 'disconnected' || outcome === 'wrong_number') {
    phoneStatus = outcome
    const detail =
      outcome === 'disconnected'
        ? `Number disconnected on ${utcDate(now)} (heard on a call)`
        : `Wrong number on ${utcDate(now)} (heard on a call)`
    verification.phone = { status: outcome, ...withAlt(detail), checkedAt, source: 'caller', sources: callerSources }
    patch.phoneStatus = outcome
    patch.phoneLineType = null
  } else if (outcome === 'closed') {
    status = 'disqualified'
    verification.business = {
      status: 'closed',
      detail: `Practice closed or retired — heard on a call ${utcDate(now)}`,
      checkedAt,
      source: 'caller',
    }
    patch.status = 'disqualified'
    patch.suppressedReason = 'closed'
    patch.suppressedAt = now
    patch.outcomeAt = now
  } else if (isReach) {
    verification.reach = {
      status: 'reached',
      detail: `Someone picked up on ${utcDate(now)} (${label.toLowerCase()})`,
      checkedAt,
      source: 'caller',
    }
    // A human reached the practice on this number: that IS the clinic's
    // number (the two-source rule, P-04 — a reach corroborates whatever the
    // prior standing was, and outranks a syntax check or a carrier database
    // that called it invalid). The caller joins the sources that state it;
    // the signal is the caller's, so the next verify keeps it as it stands.
    // The carrier's line facts are NOT touched by a reach (fix pass II,
    // V9): phone_line_type / phone_validated_at stay as the carrier left
    // them and the signal keeps its lineCheck — a human reaching the
    // practice never lowers the record.
    if (row.phone) {
      phoneStatus = 'valid'
      verification.phone = {
        status: 'valid',
        ...withAlt(`Reached on ${utcDate(now)} — the number works (heard on a call)`),
        checkedAt,
        source: 'caller',
        sources: callerSources,
        standing: 'corroborated',
        ...(verification.phone?.lineCheck ? { lineCheck: verification.phone.lineCheck } : {}),
      }
      patch.phoneStatus = 'valid'
      patch.phoneSource = 'corroborated'
    }
  }
  patch.verification = verification

  // A verdict always rescored (the hard zero is honest with no other
  // signal); a reach rescored only once the pass has looked at the record.
  // The parked clock is the config's — the stored sentence names the
  // number the sweep actually uses.
  if (isVerdict || row.verifiedAt) {
    const config = await getProspectingConfig()
    const q = computeQualityScore(
      qualityInput(
        {
          status,
          verification,
          phoneStatus,
          phoneLineType: patch.phoneLineType === null ? null : row.phoneLineType,
          businessStatus: row.businessStatus,
          reviewCount: row.reviewCount,
          websiteUrl: row.websiteUrl,
        },
        config.hygiene,
      ),
    )
    patch.qualityScore = q.score
    patch.qualityBand = q.band
    patch.qualityReasons = q.reasons
  }
  await db
    .update(schema.prospect)
    .set(patch)
    .where(and(eq(schema.prospect.id, prospectId), ne(schema.prospect.status, 'merged')))
}

/**
 * The right number, from the drawer (P-01). A record a call or a check parked
 * on a dead or wrong number has exactly one way back: someone types the
 * number that works. Stored as NANP ten digits with source `caller` (so no
 * registry or listing replaces it), standing reset to unknown (the next
 * verify checks the line), the old verdict cleared, the quality score
 * recomputed from the stored signals when the pass has looked at the row.
 */
export async function updateProspectPhone(
  prospectId: string,
  raw: string,
): Promise<{ ok: true; phone: string } | { ok: false; reason: string }> {
  const digits = nanpDigits(raw)
  const nanp = validateNanp(digits)
  if (!nanp.valid) return { ok: false, reason: nanp.reason }
  const [row] = await db
    .select({
      status: schema.prospect.status,
      verification: schema.prospect.verification,
      verifiedAt: schema.prospect.verifiedAt,
      businessStatus: schema.prospect.businessStatus,
      reviewCount: schema.prospect.reviewCount,
      websiteUrl: schema.prospect.websiteUrl,
    })
    .from(schema.prospect)
    .where(eq(schema.prospect.id, prospectId))
    .limit(1)
  if (!row) return { ok: false, reason: 'not_found' }
  // A merged duplicate's number is its survivor's to fix — a stale drawer
  // never writes onto the folded row (P-03).
  if (row.status === 'merged') return { ok: false, reason: 'merged' }
  const now = new Date()
  const verification = parseVerification(row.verification)
  // A hand-typed number is stated by one human (the two-source rule, P-04)
  // — the next verify pass checks the line and reads the standing.
  verification.phone = {
    status: 'well_formed',
    detail: `Number entered by hand on ${utcDate(now)} — line not checked yet`,
    checkedAt: now.toISOString(),
    source: 'caller',
    sources: ['caller'],
    standing: 'single_source',
  }
  const patch: Partial<typeof schema.prospect.$inferInsert> = {
    phone: digits,
    phoneSource: 'caller',
    phoneStatus: 'unknown',
    phoneLineType: null,
    phoneValidatedAt: null,
    verification,
    updatedAt: now,
  }
  if (row.verifiedAt) {
    const config = await getProspectingConfig()
    const q = computeQualityScore(
      qualityInput(
        {
          status: row.status,
          verification,
          phoneStatus: 'unknown',
          phoneLineType: null,
          businessStatus: row.businessStatus,
          reviewCount: row.reviewCount,
          websiteUrl: row.websiteUrl,
        },
        config.hygiene,
      ),
    )
    patch.qualityScore = q.score
    patch.qualityBand = q.band
    patch.qualityReasons = q.reasons
  } else if (row.status !== 'disqualified') {
    // A never-verified row's only score is a caller's verdict on the OLD
    // number (the honest zero applyCallerFeedback wrote). That verdict is
    // gone with the number: the row reads "not verified yet" again — never
    // "Parked · 0 — number disconnected" beside a number that rings, and
    // never a score invented from signals the pass has not read.
    patch.qualityScore = null
    patch.qualityBand = null
    patch.qualityReasons = null
  }
  await db
    .update(schema.prospect)
    .set(patch)
    .where(and(eq(schema.prospect.id, prospectId), ne(schema.prospect.status, 'merged')))
  return { ok: true, phone: digits }
}

/**
 * The self-serve half of the win loop (marketing-engine slice 1c). Managed
 * conversions call markConverted() from the platform UI; a SELF-SERVE
 * signup used to leave its prospect sitting open in the pipeline — the win
 * never fed the win/loss learning loop, and the call list / outreach would
 * keep targeting a practice that already signed up. Called best-effort from
 * submitOnboarding when a new clinic org is created.
 *
 * Matching is deliberately conservative — a FALSE conversion poisons the
 * win/loss numbers and silently drops a real prospect from the pipeline:
 *  1. Exact email match (prospect.email, then any crawled prospect_contact).
 *  2. Else, the signup email's DOMAIN against prospect websites — only for
 *     a non-freemail, non-disposable domain, and only when exactly ONE
 *     prospect matches (ambiguity = no match, never a guess).
 * A prospect already converted to a DIFFERENT org is left alone (and
 * matching the same org again is a no-op success).
 */
export async function convertProspectForSignup(input: {
  organizationId: string
  email: string
}): Promise<{ converted: boolean; prospectId: string | null }> {
  const none = { converted: false, prospectId: null }
  const parsed = parseEmail(input.email)
  if (!parsed) return none

  type Candidate = { id: string; status: string; convertedOrganizationId: string | null }
  let candidates: Candidate[] = []

  const [byEmail] = await db
    .select({
      id: schema.prospect.id,
      status: schema.prospect.status,
      convertedOrganizationId: schema.prospect.convertedOrganizationId,
    })
    .from(schema.prospect)
    .where(sql`lower(${schema.prospect.email}) = ${parsed.email}`)
    .limit(1)
  if (byEmail) candidates = [byEmail]

  if (candidates.length === 0) {
    // Crawled contacts store lowercased addresses; any of them naming this
    // signer is as good as the mirrored prospect.email.
    const contactRows = await db
      .select({
        id: schema.prospect.id,
        status: schema.prospect.status,
        convertedOrganizationId: schema.prospect.convertedOrganizationId,
      })
      .from(schema.prospectContact)
      .innerJoin(schema.prospect, eq(schema.prospect.id, schema.prospectContact.prospectId))
      .where(eq(schema.prospectContact.email, parsed.email))
      .limit(2)
    candidates = contactRows
  }

  if (candidates.length === 0 && !isFreeProvider(parsed.domain) && !isDisposableDomain(parsed.domain)) {
    const domainRows = await db
      .select({
        id: schema.prospect.id,
        status: schema.prospect.status,
        convertedOrganizationId: schema.prospect.convertedOrganizationId,
        websiteUrl: schema.prospect.websiteUrl,
      })
      .from(schema.prospect)
      .where(ilike(schema.prospect.websiteUrl, `%${parsed.domain}%`))
      .limit(6)
    const matched = domainRows.filter((r) => domainMatchesWebsite(parsed.domain, r.websiteUrl))
    const distinct = new Map(matched.map((r) => [r.id, r]))
    // Exactly one practice may own the domain — two candidates means the
    // ilike net caught cousins, and guessing pins the win on the wrong one.
    if (distinct.size === 1) candidates = Array.from(distinct.values())
  }

  if (candidates.length === 0) return none
  // A merged duplicate's win belongs to its survivor (P-03).
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i].status !== 'merged') continue
    const sid = await survivorOf(candidates[i].id)
    const [s] = await db
      .select({
        id: schema.prospect.id,
        status: schema.prospect.status,
        convertedOrganizationId: schema.prospect.convertedOrganizationId,
      })
      .from(schema.prospect)
      .where(eq(schema.prospect.id, sid))
      .limit(1)
    if (s) candidates[i] = s
  }
  candidates = candidates.filter((c) => c.status !== 'merged')
  if (candidates.length === 0) return none
  const already = candidates.find((c) => c.convertedOrganizationId === input.organizationId)
  if (already) return { converted: true, prospectId: already.id }
  const target = candidates.find((c) => c.status !== 'converted')
  if (!target) return none // converted to some other org — not ours to move

  await markConverted(target.id, input.organizationId)
  return { converted: true, prospectId: target.id }
}

/** Link a won prospect to its brand-new clinic org. */
export async function markConverted(
  inputProspectId: string,
  organizationId: string,
): Promise<void> {
  // The clinic is the practice: a merged duplicate's survivor is what
  // converts, and the folded row is never flipped (P-03).
  const prospectId = await survivorOf(inputProspectId)
  await db
    .update(schema.prospect)
    .set({
      status: 'converted',
      convertedOrganizationId: organizationId,
      outcomeAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.prospect.id, prospectId), ne(schema.prospect.status, 'merged')))
  await db
    .update(schema.outreachEnrollment)
    .set({ status: 'stopped_manual', stoppedAt: new Date(), stopReason: 'converted' })
    .where(
      and(
        eq(schema.outreachEnrollment.prospectId, prospectId),
        inArray(schema.outreachEnrollment.status, ['active', 'paused_ooo']),
      ),
    )
  // A signed practice is nobody's cold call (P-02).
  await releaseCallerSlot(prospectId)
}

/**
 * Fail-closed dedupe gate: is this contact already a customer, a known org,
 * or suppressed? ANY match = never enroll / never send.
 */
export async function isKnownContact(input: {
  email?: string | null
  phone?: string | null
  websiteDomain?: string | null
}): Promise<boolean> {
  const email = input.email?.toLowerCase().trim() || null
  const domain = input.websiteDomain?.toLowerCase().replace(/^www\./, '') || null
  // NANP ten digits, exactly as the prospect writers store a number — and a
  // clinic profile's "+1 …" is read the same way below.
  const phone = nanpDigits(input.phone) || null

  if (email) {
    const [sup] = await db
      .select({ id: schema.prospectSuppression.id })
      .from(schema.prospectSuppression)
      .where(eq(schema.prospectSuppression.email, email))
      .limit(1)
    if (sup) return true
    const [cust] = await db
      .select({ id: schema.customers.id })
      .from(schema.customers)
      .where(sql`lower(${schema.customers.email}) = ${email}`)
      .limit(1)
    if (cust) return true
    const [clinic] = await db
      .select({ organizationId: schema.clinicProfile.organizationId })
      .from(schema.clinicProfile)
      .where(sql`lower(${schema.clinicProfile.email}) = ${email}`)
      .limit(1)
    if (clinic) return true
  }
  if (domain) {
    const [sup] = await db
      .select({ id: schema.prospectSuppression.id })
      .from(schema.prospectSuppression)
      .where(eq(schema.prospectSuppression.domain, domain))
      .limit(1)
    if (sup) return true
    const [clinic] = await db
      .select({ organizationId: schema.clinicProfile.organizationId })
      .from(schema.clinicProfile)
      .where(
        sql`lower(replace(coalesce(${schema.clinicProfile.websiteDomain}, ''), 'www.', '')) = ${domain}`,
      )
      .limit(1)
    if (clinic) return true
  }
  if (phone) {
    const [clinic] = await db
      .select({ organizationId: schema.clinicProfile.organizationId })
      .from(schema.clinicProfile)
      .where(
        // The profile's digits, with a leading country code dropped from an
        // eleven-digit "+1 …" — the same ten the prospect side carries.
        sql`regexp_replace(regexp_replace(coalesce(${schema.clinicProfile.phone}, ''), '\\D', '', 'g'), '^1(\\d{10})$', '\\1') = ${phone}::text`,
      )
      .limit(1)
    if (clinic) return true
  }
  return false
}
