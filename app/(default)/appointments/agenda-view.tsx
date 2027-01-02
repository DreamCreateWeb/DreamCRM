'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useOptimistic, useState, useTransition, useRef } from 'react'
import type {
  AppointmentRow,
  AppointmentDayGroup,
  AppointmentListFilters,
  AppointmentFilterMeta,
  AppointmentStatus,
} from '@/lib/services/appointments'
import {
  APPOINTMENT_AGING_TIER,
  agingBorderClass,
  appointmentFlagGlyphs,
  type Tone,
} from '@/lib/ui/encodings'
import { PageFrame } from '@/components/ui/page-frame'
import { PagePulse } from '@/components/ui/page-pulse'
import { ActionButton } from '@/components/ui/action-button'
import { StatusPill } from '@/components/ui/status-pill'
import { FilterChip } from '@/components/ui/filter-chip'
import { GlyphCluster } from '@/components/ui/glyph-cluster'
import { IntakeAlertPill } from '@/components/ui/intake-alert-pill'
import { TagChip } from '@/components/ui/tag-chip'
import { EncodingLegend } from '@/components/ui/encoding-legend'
import { EmptyState } from '@/components/ui/empty-state'
import { BulkBar } from '@/components/ui/bulk-bar'
import { FlashToast } from '@/components/ui/flash-toast'
import { PendingVeil } from '@/components/ui/pending-veil'
import { usePopoverDismiss } from '@/components/ui/use-popover-dismiss'
import { SearchInput } from '@/components/ui/search-input'
import { addDaysYmd, todayYmd, MAX_FOLLOWUP_TITLE_LEN } from '@/lib/types/followups'
import {
  appointmentViewFiltersToQuery,
  isEmptyAppointmentViewFilters,
  describeAppointmentViewFilters,
  appointmentSourceLabel as sourceLabel,
  type AppointmentViewFilters,
} from '@/lib/types/appointment-views'
import SavedViewsBar, { type SavedViewChip } from '@/components/saved-views/saved-views-bar'
import NewBookingDrawer from './new-booking-drawer'
import AppointmentDrawer from './appointment-drawer'
import { scheduleSourceCopy, type PmsLink } from '@/lib/pms-link'
import { formatClinicTime } from '@/lib/format-datetime'
import { confirmAppointmentAction, markCompletedAction, bulkSendRemindersAction, bulkSetAppointmentStatusAction, bulkCreateFollowupsForPatientsAction, createAppointmentViewAction, deleteAppointmentViewAction } from './actions'

// Status carries categorical state only (timing lives on the aging border,
// per-row flags on the glyphs). Tones from the semantic contract:
// scheduled = warn (needs OUR confirmation text), confirmed = ok,
// completed = neutral (inert/done), cancelled + no-show = urgent (problem).
const STATUS_TONE: Record<AppointmentStatus, Tone> = {
  scheduled: 'warn',
  confirmed: 'ok',
  completed: 'neutral',
  cancelled: 'urgent',
  no_show: 'urgent',
}
const STATUS_LABEL: Record<AppointmentStatus, string> = {
  scheduled: 'Unconfirmed',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
}
const STATUS_TITLE: Record<AppointmentStatus, string> = {
  scheduled: "Hasn't confirmed yet — send a reminder",
  confirmed: 'The patient confirmed this visit',
  completed: 'This visit is done',
  cancelled: 'This visit was cancelled',
  no_show: "The patient didn't show",
}

// Legend glyphs, in the order appointmentFlagGlyphs emits them.
const LEGEND_GLYPHS = [
  'medicalAlert',
  'newPatient',
  'lapsedReturning',
  'birthday',
  'balance',
  'missingIntakeThis',
  'unconfirmed48h',
  'bookedJustNow',
  'rescheduled',
  'reminderSent',
  'optedOut',
] as const

const LEGEND_PILLS = [
  { tone: 'warn' as Tone, label: 'Unconfirmed', meaning: "Hasn't confirmed yet — send a reminder" },
  { tone: 'ok' as Tone, label: 'Confirmed', meaning: 'The patient confirmed this visit' },
  { tone: 'neutral' as Tone, label: 'Completed', meaning: 'This visit is done' },
  { tone: 'urgent' as Tone, label: 'Cancelled', meaning: 'This visit was cancelled' },
  { tone: 'urgent' as Tone, label: 'No-show', meaning: "The patient didn't show" },
  { tone: 'warn' as Tone, label: 'Needs rebooking', meaning: 'Cancelled/no-show with nothing booked ahead — chase + rebook' },
]

const WINDOW_LABELS: Array<{ key: NonNullable<AppointmentListFilters['window']>; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'this_week', label: 'This week' },
  { key: 'next_14d', label: 'Next 14 days' },
  { key: 'all_upcoming', label: 'All upcoming' },
  { key: 'past_30d', label: 'Past 30 days' },
]

// Attention chips carrying an emoji/icon MUST pass `title` (design-system rule).
const ATTENTION_LABELS: Array<{
  key: NonNullable<AppointmentListFilters['attention']>[number]
  label: string
  title?: string
}> = [
  { key: 'unconfirmed', label: 'Unconfirmed', title: 'Visits the patient still needs to confirm' },
  { key: 'needs_intake', label: '📝 Needs intake', title: 'Visits with no intake form on file yet' },
  { key: 'new_patients', label: '★ New patients', title: 'First-time or recently-joined patients' },
  { key: 'has_balance', label: '$ Has balance', title: 'Patients who owe an outstanding balance' },
  { key: 'lapsed_rebooking', label: '💤 Lapsed rebooking', title: 'Lapsed patients who booked again — welcome them back' },
  { key: 'needs_rebooking', label: '↩ Needs rebooking', title: 'Cancelled / no-show in the last 60 days with nothing booked ahead — chase + rebook' },
  { key: 'cancelled', label: 'Cancelled', title: 'Cancelled visits to recover' },
  { key: 'no_show', label: 'No-show', title: 'Visits the patient missed' },
  { key: 'unmarked', label: '❓ Did it happen?', title: 'Past visits nobody marked yet — a quick outcome keeps your numbers true (completed visits also power review asks + surveys)' },
]


function emptyCopy(filters: AppointmentListFilters, pmsLink: PmsLink): {
  icon: string
  title: string
  body: string
  /** When the copy names a specific next step, this hands it over (replaces
   *  the generic "+ New booking" primary; still exactly one primary). */
  action?: { href: string; label: string }
} {
  if (filters.attention?.includes('unconfirmed')) {
    return { icon: '✅', title: 'No unconfirmed appointments — nice.', body: 'Everything in this window is confirmed.' }
  }
  if (filters.attention?.includes('cancelled') || filters.attention?.includes('no_show')) {
    return { icon: '🌿', title: 'No cancellations to recover from — keep going.', body: 'Great front-desk discipline.' }
  }
  if (filters.attention?.includes('needs_intake')) {
    return { icon: '📋', title: 'All upcoming visitors have their intake on file.', body: 'Nothing to chase.' }
  }
  if (filters.attention?.includes('lapsed_rebooking')) {
    return {
      icon: '🌱',
      title: 'No lapsed-patient rebookings in this window.',
      body: 'Run a recall campaign to bring them back.',
      action: { href: '/growth/outreach?new=1', label: 'Start a recall campaign' },
    }
  }
  if (filters.attention?.includes('needs_rebooking')) {
    return { icon: '🌿', title: 'Nobody waiting to be rebooked.', body: 'Every recent cancellation or no-show already has a next visit on the books.' }
  }
  if (filters.window === 'today') {
    // With no PMS this list holds only website + staff bookings — an empty
    // today is NOT a quiet morning; say what it is and open the door that
    // fills it (docs/ACTIVATION.md law 3). Same copy home as the Overview.
    const source = scheduleSourceCopy(pmsLink)
    if (source) {
      return { icon: '🗓️', title: source.title, body: source.body, action: { href: source.href, label: source.cta } }
    }
    return {
      icon: '☕',
      title: 'Nothing booked today.',
      body: 'Go enjoy a quiet morning, or send your booking link out to fill the gaps.',
      action: { href: '/website/share', label: 'Share your booking link' },
    }
  }
  return {
    icon: '📅',
    title: 'No appointments in this window.',
    body: 'Try a wider date range, or share your booking link.',
    action: { href: '/website/share', label: 'Share your booking link' },
  }
}

// Stable empty base for the optimistic-confirmed set (useOptimistic resets to it).
const EMPTY_CONFIRMED: Set<string> = new Set()

export default function AgendaView({
  groups,
  meta,
  filters,
  orgName,
  savedViews = [],
  intakeOpen = true,
  pmsLink = { kind: 'connected' },
  timeZone,
}: {
  /** The CLINIC's timezone. Row times are the clinic's wall clock — the same
   *  clock the day headers are grouped by — and the same string on the server
   *  and in the browser. (They used to be the viewer's own clock, so the
   *  server, which runs in UTC, rendered "6:00 AM" for a visit the browser
   *  then repainted as "12:00 AM": a hydration error on every load.) */
  timeZone: string
  groups: AppointmentDayGroup[]
  meta: AppointmentFilterMeta
  filters: AppointmentListFilters
  orgName: string
  savedViews?: SavedViewChip[]
  /** The Intake Forms door (law 1): closed = no 'Needs intake' chip. */
  intakeOpen?: boolean
  /** Is a PMS feeding this clinic (lib/pms-link.ts)? Off, an empty "today"
   *  names its source instead of calling the morning quiet (law 3). */
  pmsLink?: PmsLink
}) {
  const router = useRouter()
  const params = useSearchParams()
  // ?appt=<id> deep-links straight to a visit's drawer (Overview activity, the
  // patient timeline, ⌘K). Like ?new=1, we seed React state from the param then
  // strip it so closing + refreshing doesn't re-pop the drawer.
  const [openDetail, setOpenDetail] = useState<string | null>(() => params.get('appt'))
  // ?new=1 (the header "+ New ▾" quick-create + ⌘K "Add a booking") opens the
  // new-booking drawer on arrival, then we strip the param so closing it and
  // refreshing doesn't pop the drawer back open.
  const [newBookingOpen, setNewBookingOpen] = useState(() => params.get('new') === '1')
  // ?new=1&patient=<id> (the Gmail inbox's patient card, the record) opens the
  // drawer with that patient already picked — no second search for a person
  // the caller just showed. Read once with the deep-link, stripped with it.
  const [initialPatientId] = useState<string | null>(() => (params.get('new') === '1' ? params.get('patient') : null))
  // The "Book next visit" door on the Marked-done toast: the patient whose
  // visit was just completed with nothing booked after it, plus the recall
  // day + visit type the booking form opens on. Cleared when the drawer closes.
  const [nextVisitBook, setNextVisitBook] = useState<{
    patientId: string
    dateKey: string | null
    type: string | null
  } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [searchInput, setSearchInput] = useState(filters.search ?? '')
  // Optimistically mark a row confirmed the instant you click — the action +
  // revalidation catch up behind it (front desk confirms all day; the wait felt slow).
  const [optimisticConfirmed, addOptimisticConfirmed] = useOptimistic<Set<string>, string>(
    EMPTY_CONFIRMED,
    (current, id) => new Set(current).add(id),
  )
  // Same optimistic pattern for "Mark done" on past-but-open visits — the front
  // desk reconciles the day's schedule in a rapid pass, so the row flips instantly.
  const [optimisticCompleted, addOptimisticCompleted] = useOptimistic<Set<string>, string>(
    EMPTY_CONFIRMED,
    (current, id) => new Set(current).add(id),
  )
  // And for CANCEL from the drawer (2026-08-12, owner-caught: the row kept its
  // old status until a hard refresh). The row flips the instant the drawer's
  // cancel fires; the action's revalidation + refresh land behind it.
  const [optimisticCancelled, addOptimisticCancelled] = useOptimistic<Set<string>, string>(
    EMPTY_CONFIRMED,
    (current, id) => new Set(current).add(id),
  )
  const [navPending, startTransition] = useTransition()
  const [bulkPending, startBulk] = useTransition()
  const [toast, setToast] = useState<{
    message: string
    tone: 'ok' | 'warn' | 'urgent'
    /** One inline verb ("Book next visit") — the toast dismisses on click. */
    action?: { label: string; onClick: () => void }
  } | null>(null)

  // Consume the ?new=1 / ?appt= deep-links once: drop them from the URL
  // (replace, no history entry) so each drawer's open state is owned by React
  // from here on.
  useEffect(() => {
    if (params.get('new') !== '1' && !params.get('appt')) return
    const next = new URLSearchParams(params.toString())
    next.delete('new')
    next.delete('appt')
    next.delete('patient')
    const qs = next.toString()
    router.replace(qs ? `/appointments?${qs}` : '/appointments')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString())
    if (value === null || value === '') next.delete(key); else next.set(key, value)
    startTransition(() => router.push(`/appointments?${next.toString()}`))
  }

  function toggleAttention(key: NonNullable<AppointmentListFilters['attention']>[number]) {
    const cur = new Set(filters.attention ?? [])
    if (cur.has(key)) cur.delete(key); else cur.add(key)
    setParam('attention', Array.from(cur).join(',') || null)
  }

  function submitSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setParam('q', searchInput.trim() || null)
  }

  function toggleRow(id: string) {
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function toggleDay(rows: AppointmentRow[]) {
    const dayIds = rows.map((r) => r.id)
    const allOn = dayIds.every((id) => selected.has(id))
    setSelected((cur) => {
      const next = new Set(cur)
      if (allOn) dayIds.forEach((id) => next.delete(id))
      else dayIds.forEach((id) => next.add(id))
      return next
    })
  }

  function onConfirm(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    startTransition(async () => {
      addOptimisticConfirmed(id)
      try {
        await confirmAppointmentAction(id)
      } catch {
        // The optimistic confirm reverts when the transition ends; tell the
        // user why instead of letting the pill silently snap back.
        setToast({ message: "Couldn't confirm that visit — please try again.", tone: 'urgent' })
      }
    })
  }

  function onComplete(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    startTransition(async () => {
      addOptimisticCompleted(id)
      try {
        const r = await markCompletedAction(id)
        // Completing a visit auto-sends the review request (Google-first) — tell
        // the front desk it went out so the loop feels real. And when NOTHING
        // is on the books after this visit, the toast carries the one verb
        // that matters next: book it, with the form seeded on the patient's
        // recall day and this visit's type. A known-false only — an
        // unreadable check stays a plain "Marked done."
        const message = r.reviewSent ? 'Marked done — review request sent.' : 'Marked done.'
        const patientId = r.patientId
        if (r.nextVisitBooked === false && patientId) {
          setToast({
            message: `${message} Nothing is booked after it yet.`,
            tone: 'ok',
            action: {
              label: 'Book next visit',
              onClick: () => {
                setNextVisitBook({ patientId, dateKey: r.nextVisitDateKey ?? null, type: r.visitType ?? null })
                setNewBookingOpen(true)
              },
            },
          })
        } else {
          setToast({ message, tone: 'ok' })
        }
      } catch {
        setToast({ message: "Couldn't mark that visit done — please try again.", tone: 'urgent' })
      }
    })
  }

  const [followupOpen, setFollowupOpen] = useState(false)
  // Dismiss contract for the follow-up composer: Esc + outside-click. The ref
  // wraps trigger AND panel so the trigger still toggles.
  const followupPopRef = useRef<HTMLDivElement | null>(null)
  usePopoverDismiss(followupOpen, followupPopRef, () => setFollowupOpen(false))
  // Which bulk action is running — the shared bulkPending still disables the
  // bar, but only the pressed button shows the spinner.
  const [activeBulk, setActiveBulk] = useState<string | null>(null)

  function onBulkSend() {
    const ids = Array.from(selected)
    if (ids.length === 0) return
    setActiveBulk('send')
    startBulk(async () => {
      try {
      const r = await bulkSendRemindersAction(ids, 'email')
      setToast({ message: `Sent ${r.sent} reminder${r.sent === 1 ? '' : 's'}${r.skipped ? ` · skipped ${r.skipped}` : ''}${r.errors.length ? ` · ${r.errors.length} error${r.errors.length === 1 ? '' : 's'}` : ''}`, tone: r.errors.length ? 'warn' : 'ok' })
      setSelected(new Set())
      } finally {
        setActiveBulk(null)
      }
    })
  }

  // Bulk end-of-day reconciliation — mark the selected visits completed/no-show
  // at once. `verb` is the toast phrasing ("completed" / "as no-show").
  function onBulkStatus(status: 'completed' | 'no_show', verb: string) {
    const ids = Array.from(selected)
    if (ids.length === 0) return
    setActiveBulk(`status-${status}`)
    startBulk(async () => {
      try {
      const r = await bulkSetAppointmentStatusAction(ids, status)
      setToast({ message: `Marked ${r.updated} ${verb}${r.skipped ? ` · skipped ${r.skipped}` : ''}`, tone: r.skipped ? 'warn' : 'ok' })
      setSelected(new Set())
      } finally {
        setActiveBulk(null)
      }
    })
  }

  // Selected appointments → their unique patients (one follow-up per patient
  // even if you picked two of their visits).
  const selectedPatientIds = useMemo(() => {
    const idToPatient = new Map<string, string>()
    for (const g of groups) for (const r of g.rows) idToPatient.set(r.id, r.patientId)
    const out = new Set<string>()
    for (const id of Array.from(selected)) {
      const p = idToPatient.get(id)
      if (p) out.add(p)
    }
    return Array.from(out)
  }, [selected, groups])

  function onBulkFollowup(title: string, dueDate: string) {
    if (selectedPatientIds.length === 0 || !title.trim()) return
    startBulk(async () => {
      const r = await bulkCreateFollowupsForPatientsAction(selectedPatientIds, { title, dueDate: dueDate || null })
      if (r.ok) {
        setToast({ message: `Added ${r.created} follow-up${r.created === 1 ? '' : 's'}`, tone: 'ok' })
        setSelected(new Set())
        setFollowupOpen(false)
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nav-badges:refresh'))
      } else {
        setToast({ message: r.error, tone: 'urgent' })
      }
    })
  }

  const totalRows = useMemo(() => groups.reduce((acc, g) => acc + g.rows.length, 0), [groups])

  const unconfirmedRows = useMemo(
    () => groups.reduce((n, g) => n + g.rows.filter((r) => r.status === 'scheduled').length, 0),
    [groups],
  )

  // Saved-views bar inputs — the agenda filters map 1:1 onto the view shape.
  const currentViewFilters: AppointmentViewFilters = {
    window: filters.window,
    attention: filters.attention,
    providerId: filters.providerId,
    source: filters.source,
    search: filters.search,
  }
  const currentViewQuery = appointmentViewFiltersToQuery(currentViewFilters)
  const viewIsEmpty = isEmptyAppointmentViewFilters(currentViewFilters)
  const providerNameMap = useMemo(
    () => new Map(meta.providers.map((p) => [p.id, p.displayName])),
    [meta.providers],
  )
  const viewSuggestedName = describeAppointmentViewFilters(currentViewFilters, providerNameMap)
  const viewIsActiveSaved = !viewIsEmpty && savedViews.some((v) => v.query === currentViewQuery)

  return (
    <PageFrame
        group="Daily"
        clinicName={orgName}
        title="Appointments"
        subtitle={
          totalRows === 0
            ? 'Confirm, reschedule, and follow up on the visits on your books.'
            : `${totalRows} ${totalRows === 1 ? 'booking' : 'bookings'} in view — confirm, reschedule, and follow up.`
        }
        legend={
          <EncodingLegend
            glyphs={[...LEGEND_GLYPHS]}
            aging="appointments"
            pills={LEGEND_PILLS}
          />
        }
        actions={
          <>
            <ActionButton variant="secondary" href="/settings/automations/emails?email=appointment_reminder">
              Reminders &amp; emails
            </ActionButton>
            {totalRows > 0 && (
              <ActionButton
                variant="ghost"
                href={currentViewQuery ? `/appointments/export?${currentViewQuery}` : '/appointments/export'}
                target="_blank"
              >
                Export CSV
              </ActionButton>
            )}
            <ActionButton variant="primary" onClick={() => setNewBookingOpen(true)}>
              + New booking
            </ActionButton>
          </>
        }
    >
      <PagePulse
        facts={[
          { label: totalRows === 1 ? 'booking in view' : 'bookings in view', value: totalRows },
          ...(unconfirmedRows > 0 ? [{ label: 'still unconfirmed', value: unconfirmedRows, tone: 'warn' as const }] : []),
        ]}
      />

      {newBookingOpen && (
        <NewBookingDrawer
          onClose={() => {
            setNewBookingOpen(false)
            setNextVisitBook(null)
          }}
          initialPatientId={nextVisitBook?.patientId ?? initialPatientId}
          defaultDate={nextVisitBook?.dateKey ?? null}
          defaultType={nextVisitBook?.type ?? null}
          onBooked={(pmsNote) =>
            setToast(
              pmsNote
                ? { message: `Booked. ${pmsNote}`, tone: 'warn' }
                : { message: 'Booked.', tone: 'ok' },
            )
          }
        />
      )}

      {/* ── Filters ──────────────────────────────────────────────────── */}
      <div className="v2-panel p-4 mb-4 space-y-3">
        {/* Date window row */}
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mr-0.5">When:</span>
          {WINDOW_LABELS.map((w) => (
            <FilterChip
              key={w.key}
              active={(filters.window ?? 'next_14d') === w.key}
              onClick={() => setParam('window', w.key === 'next_14d' ? null : w.key)}
            >
              {w.label}
            </FilterChip>
          ))}
        </div>
        {/* Needs-attention row + the staff/source pickers + search — each
            group labeled or divided so eleven controls don't read as one
            undifferentiated strip. */}
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400 mr-0.5">Show:</span>
          {ATTENTION_LABELS.filter((c) => intakeOpen || c.key !== 'needs_intake').map((a) => (
            <FilterChip
              key={a.key}
              active={(filters.attention ?? []).includes(a.key)}
              onClick={() => toggleAttention(a.key)}
              title={a.title}
            >
              {a.label}
            </FilterChip>
          ))}
          {(meta.providers.length > 0 || meta.sources.length > 0) && (
            <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-[color:var(--color-hairline-strong)]" />
          )}
          {meta.providers.length > 0 && (
            <select
              value={filters.providerId ?? ''}
              onChange={(e) => setParam('provider', e.target.value || null)}
              className="form-select text-xs py-1"
              title="Filter by staff member"
            >
              <option value="">Any staff</option>
              {meta.providers.map((p) => (
                <option key={p.id} value={p.id}>{p.displayName}</option>
              ))}
            </select>
          )}
          {meta.sources.length > 0 && (
            <select
              value={filters.source ?? ''}
              onChange={(e) => setParam('source', e.target.value || null)}
              className="form-select text-xs py-1"
              title="Filter by how the booking came in"
            >
              <option value="">Any source</option>
              {meta.sources.map((s) => (
                <option key={s} value={s}>{sourceLabel(s)}</option>
              ))}
            </select>
          )}
          <form onSubmit={submitSearch} className="flex-1 min-w-[200px] ml-auto">
            <SearchInput
              value={searchInput}
              onChange={setSearchInput}
              onClear={() => {
                setSearchInput('')
                setParam('q', null)
              }}
              placeholder="Search patient, email, phone, or notes"
              enterHint
            />
          </form>
        </div>
      </div>

      {/* ── Saved views (named filter combos) ────────────────────────── */}
      <SavedViewsBar
        basePath="/appointments"
        allLabel="Next 14 days"
        views={savedViews}
        currentQuery={currentViewQuery}
        isEmpty={viewIsEmpty}
        isActiveSaved={viewIsActiveSaved}
        suggestedName={viewSuggestedName}
        onSave={(name) => createAppointmentViewAction(name, currentViewFilters)}
        onDelete={(id) => deleteAppointmentViewAction(id)}
      />

      {/* ── Agenda ───────────────────────────────────────────────────── */}
      {groups.length === 0 ? (
        <AgendaEmptyState filters={filters} onNewBooking={() => setNewBookingOpen(true)} pmsLink={pmsLink} />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <DaySection
              key={g.date.toISOString()}
              group={g}
              timeZone={timeZone}
              selected={selected}
              onToggleDay={() => toggleDay(g.rows)}
              onToggleRow={toggleRow}
              onOpen={(id) => setOpenDetail(id)}
              onConfirm={onConfirm}
              onComplete={onComplete}
              optimisticConfirmed={optimisticConfirmed}
              optimisticCompleted={optimisticCompleted}
              optimisticCancelled={optimisticCancelled}
            />
          ))}
        </div>
      )}

      {/* ── Sticky bulk action bar ───────────────────────────────────── */}
      <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
        <ActionButton variant="primary" size="sm" onClick={onBulkSend} pending={activeBulk === 'send'} disabled={bulkPending}>
          {`Send ${selected.size} reminder${selected.size === 1 ? '' : 's'}`}
        </ActionButton>
        <ActionButton variant="secondary" size="sm" onClick={() => onBulkStatus('completed', 'completed')} pending={activeBulk === 'status-completed'} disabled={bulkPending}>
          Mark completed
        </ActionButton>
        <ActionButton variant="secondary" size="sm" onClick={() => onBulkStatus('no_show', 'as no-show')} pending={activeBulk === 'status-no_show'} disabled={bulkPending}>
          Mark no-show
        </ActionButton>
        <div ref={followupPopRef} className="relative">
          <ActionButton variant="secondary" size="sm" onClick={() => setFollowupOpen((o) => !o)} disabled={bulkPending}>
            Add follow-up
          </ActionButton>
          {followupOpen && (
            <BulkFollowupComposer
              count={selectedPatientIds.length}
              pending={bulkPending}
              onSubmit={onBulkFollowup}
              onClose={() => setFollowupOpen(false)}
            />
          )}
        </div>
      </BulkBar>

      {/* Same feedback Patients gives: the click registered, results are
          on their way (never a scrim; rows still snap). */}
      {navPending && <PendingVeil />}
      {toast && <FlashToast message={toast.message} tone={toast.tone} action={toast.action} onDone={() => setToast(null)} />}

      {openDetail && (
        <AppointmentDrawer
          appointmentId={openDetail}
          timeZone={timeZone}
          onClose={() => setOpenDetail(null)}
          onCancelled={addOptimisticCancelled}
        />
      )}
    </PageFrame>
  )
}

function DaySection({
  group,
  timeZone,
  selected,
  onToggleDay,
  onToggleRow,
  onOpen,
  onConfirm,
  onComplete,
  optimisticConfirmed,
  optimisticCompleted,
  optimisticCancelled,
}: {
  group: AppointmentDayGroup
  timeZone: string
  selected: Set<string>
  onToggleDay: () => void
  onToggleRow: (id: string) => void
  onOpen: (id: string) => void
  onConfirm: (id: string, e: React.MouseEvent) => void
  onComplete: (id: string, e: React.MouseEvent) => void
  optimisticConfirmed: Set<string>
  optimisticCompleted: Set<string>
  optimisticCancelled: Set<string>
}) {
  const allSelected = group.rows.length > 0 && group.rows.every((r) => selected.has(r.id))
  const stillUnconfirmed = group.rows.filter(
    (r) => r.status === 'scheduled' && !optimisticConfirmed.has(r.id),
  ).length
  return (
    <section>
      <div className="sticky top-16 z-10 bg-[color:var(--color-surface-sunk)]/95 backdrop-blur px-4 py-2 mb-2 rounded-[var(--r-md)] ring-1 ring-inset ring-[color:var(--color-hairline)] flex items-center gap-3">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={onToggleDay}
          className="form-checkbox shrink-0"
          aria-label={`Select all ${group.label}`}
        />
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">{group.label}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
          {group.totals.booked} booked
          {group.totals.confirmed > 0 && ` · ${group.totals.confirmed} confirmed`}
          {stillUnconfirmed > 0 && ` · ${stillUnconfirmed} still need a text`}
        </p>
      </div>
      <ul className="space-y-2">
        {group.rows.map((r) => (
          <AppointmentRowCard
            key={r.id}
            row={r}
            timeZone={timeZone}
            selected={selected.has(r.id)}
            onToggle={() => onToggleRow(r.id)}
            onOpen={() => onOpen(r.id)}
            onConfirm={(e) => onConfirm(r.id, e)}
            onComplete={(e) => onComplete(r.id, e)}
            confirmedOptimistic={optimisticConfirmed.has(r.id)}
            completedOptimistic={optimisticCompleted.has(r.id)}
            cancelledOptimistic={optimisticCancelled.has(r.id)}
          />
        ))}
      </ul>
    </section>
  )
}

function AppointmentRowCard({
  row,
  timeZone,
  selected,
  onToggle,
  onOpen,
  onConfirm,
  onComplete,
  confirmedOptimistic,
  completedOptimistic,
  cancelledOptimistic,
}: {
  row: AppointmentRow
  timeZone: string
  selected: boolean
  onToggle: () => void
  onOpen: () => void
  onConfirm: (e: React.MouseEvent) => void
  onComplete: (e: React.MouseEvent) => void
  confirmedOptimistic: boolean
  completedOptimistic: boolean
  cancelledOptimistic: boolean
}) {
  const typeLabel = row.type.replace(/_/g, ' ')
  // Reflect an in-flight confirm/complete immediately (the button hides, the pill flips).
  const status = cancelledOptimistic
    ? 'cancelled'
    : completedOptimistic
      ? 'completed'
      : confirmedOptimistic && row.status === 'scheduled'
        ? 'confirmed'
        : row.status
  // A past visit that's still open (scheduled/confirmed) is the one that needs
  // marking done — surface it inline so the front desk doesn't open the drawer.
  const isPastOpen =
    (status === 'scheduled' || status === 'confirmed') &&
    new Date(row.startTime).getTime() < Date.now()
  return (
    // A PLAIN list item that happens to be clickable, NOT an `li[role=button]`.
    // It used to be the latter, and that broke two things at once: a button may
    // not contain the checkbox, the patient link and the inline Confirm /
    // Mark-done actions this row carries (`nested-interactive` — a screen
    // reader tabbing in finds controls inside something announced as a single
    // button), and an element with role=button is no longer a `listitem`, so
    // the surrounding <ul> had no list items in it at all (`list`). Both rules
    // clear together here.
    //
    // The keyboard path is now a REAL button on the visit type below, which is
    // also a better reading: "cleaning, button" inside a list item, rather than
    // one giant "Open Riley's visit, button" with controls buried in it. The
    // whole-row click stays — a bare onClick on a non-interactive element,
    // which is the established pattern on this surface (eslint.config.mjs
    // turns the interaction rules off precisely because hundreds of rows and
    // cards do this) and is legitimate now that the keyboard has its own door.
    <li
      onClick={onOpen}
      className={`v2-card px-4 py-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-900/30 border-l-4 ${agingBorderClass(APPOINTMENT_AGING_TIER[row.agingLevel])} ${
        // Selected row = teal inner ring + faint teal wash (selection ≠ status).
        selected ? 'bg-teal-500/5 ring-1 ring-inset ring-teal-500/40' : ''
      }`}
    >
      {/* On a phone the status cluster takes its own line under the visit
          (found driving the schedule at 390px, 2027-01-01: beside it, the
          cluster squeezed the middle column until the patient's name read
          "Marc…" and the provider wrapped a word at a time). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
        <input
          type="checkbox"
          checked={selected}
          onChange={(e) => { e.stopPropagation(); onToggle() }}
          onClick={(e) => e.stopPropagation()}
          className="form-checkbox shrink-0"
          aria-label={`Select ${row.patientName}`}
        />
        <div className="shrink-0 w-20 text-sm font-mono-num font-medium text-gray-700 dark:text-gray-300 tabular-nums">
          {formatClinicTime(row.startTime, timeZone)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {/* The row's keyboard door. The accessible name LEADS with the
                visible label so it satisfies Label-in-Name (WCAG 2.5.3) while
                still saying whose visit it opens — "cleaning" alone is not
                enough when six rows say cleaning. */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onOpen()
              }}
              aria-label={`${typeLabel} — open ${row.patientName}'s visit`}
              className="text-sm font-semibold text-gray-800 dark:text-gray-100 capitalize truncate text-left focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {typeLabel}
            </button>
            {row.durationMinutes && (
              <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{row.durationMinutes}m</span>
            )}
            {row.providerName && (
              <span className="text-xs text-gray-500 dark:text-gray-400">· with {row.providerName}</span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap mt-0.5">
            <Link
              href={`/patients/${row.patientId}`}
              onClick={(e) => e.stopPropagation()}
              className="text-sm font-medium text-gray-700 dark:text-gray-200 hover:underline truncate"
            >
              {row.patientName}
            </Link>
            <GlyphCluster glyphs={appointmentFlagGlyphs({ ...row.flags, medicalAlert: !!row.intakeAlerts })} cap={4} />
            {/* The chair read (ML-27): the hygienist sees "⚠ Allergic to
                penicillin" before the patient sits down — the full list is
                in the drawer's Intake section. */}
            {row.intakeAlerts && <IntakeAlertPill alerts={row.intakeAlerts.alerts} />}
          </div>
          {row.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {row.tags.slice(0, 4).map((t) => (
                <TagChip key={t.id} name={t.name} color={t.color} size="xs" />
              ))}
            </div>
          )}
          {row.notes && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-1 italic">&ldquo;{row.notes}&rdquo;</p>
          )}
        </div>
        {/* Wraps instead of squeezing: the pill cluster stacks onto a second
            row on narrow panes rather than crushing the patient name. */}
        <div className="flex w-full flex-wrap items-center justify-start gap-x-2 gap-y-1 pl-7 sm:w-auto sm:max-w-[45%] sm:shrink-0 sm:justify-end sm:pl-0">
          {isPastOpen && (
            <ActionButton
              variant="secondary"
              size="sm"
              onClick={onComplete}
              title="Mark this visit done — this sends the review request"
            >
              Mark done
            </ActionButton>
          )}
          {status === 'scheduled' && !isPastOpen && (
            <ActionButton
              variant="secondary"
              size="sm"
              onClick={onConfirm}
              title="Mark as confirmed (manual override)"
            >
              Confirm
            </ActionButton>
          )}
          <StatusPill tone={STATUS_TONE[status]} title={STATUS_TITLE[status]}>
            {STATUS_LABEL[status]}
          </StatusPill>
          {/* In-office flow breadcrumb — set from the drawer on today's visits. */}
          {(status === 'scheduled' || status === 'confirmed') &&
            (row.seatedAt ? (
              <StatusPill tone="ok" title="In the chair">🪑 Seated</StatusPill>
            ) : row.arrivedAt ? (
              <StatusPill tone="info" title="Checked in — in the waiting room">🚪 Arrived</StatusPill>
            ) : null)}
          {row.needsRebooking && (
            <StatusPill tone="warn" title="Cancelled / no-show with nothing booked ahead — open this row to rebook">
              ↩ Rebook
            </StatusPill>
          )}
        </div>
      </div>
    </li>
  )
}

function AgendaEmptyState({
  filters,
  onNewBooking,
  pmsLink = { kind: 'connected' },
}: {
  filters: AppointmentListFilters
  onNewBooking: () => void
  pmsLink?: PmsLink
}) {
  const copy = emptyCopy(filters, pmsLink)
  return (
    <EmptyState
      icon={copy.icon}
      title={copy.title}
      body={copy.body}
      action={
        copy.action ? (
          // The copy named this exact step — hand it over. New booking stays
          // one tier down so there's still exactly one primary.
          <div className="flex flex-wrap items-center justify-center gap-2">
            <ActionButton variant="primary" href={copy.action.href}>
              {copy.action.label}
            </ActionButton>
            <ActionButton variant="secondary" onClick={onNewBooking}>
              + New booking
            </ActionButton>
          </div>
        ) : (
          <ActionButton variant="primary" onClick={onNewBooking}>
            + New booking
          </ActionButton>
        )
      }
    />
  )
}

/**
 * Compact composer for the agenda's bulk "Add follow-up" — opens upward from
 * the sticky bulk bar. Creates one follow-up per selected (deduped) patient,
 * e.g. "Call back about rebooking" for everyone who no-showed today.
 */
function BulkFollowupComposer({
  count,
  pending,
  onSubmit,
  onClose,
}: {
  count: number
  pending: boolean
  onSubmit: (title: string, dueDate: string) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState(addDaysYmd(todayYmd(), 3))
  return (
    <div className="absolute bottom-full left-0 mb-2 w-72 rounded-lg border border-[color:var(--color-hairline)] bg-[color:var(--color-surface-2)] p-2.5 shadow-[var(--shadow-modal)]">
      <p className="mb-1.5 text-xs font-medium text-gray-700 dark:text-gray-200">
        Follow-up for {count} patient{count === 1 ? '' : 's'}
      </p>
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value.slice(0, MAX_FOLLOWUP_TITLE_LEN))}
        onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(title, dueDate); if (e.key === 'Escape') onClose() }}
        placeholder="e.g. Call about rebooking"
        className="form-input w-full text-xs py-1"
      />
      <div className="mt-2 flex items-center gap-2">
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="form-input text-xs py-1 flex-1"
          aria-label="Due date"
        />
        <ActionButton variant="primary" size="sm" onClick={() => onSubmit(title, dueDate)} pending={pending} disabled={!title.trim() || count === 0}>
          Add
        </ActionButton>
      </div>
    </div>
  )
}
