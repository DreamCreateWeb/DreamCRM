'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import type { AppointmentDetail } from '@/lib/services/appointments'
import { appointmentFlagGlyphs, type Tone } from '@/lib/ui/encodings'
import { useFocusTrap } from '@/components/ui/use-focus-trap'
import { useDrawerExit } from '@/components/ui/use-drawer-exit'
import { ActionButton } from '@/components/ui/action-button'
import { StatusPill } from '@/components/ui/status-pill'
import { GlyphCluster } from '@/components/ui/glyph-cluster'
import { useToast } from '@/components/ui/toast'
import { Skeleton } from '@/components/ui/skeleton'
import FollowupQuickAdd from '@/components/followups/followup-quick-add'
import PatientTagControl from '@/components/tags/patient-tag-control'
import SendIntakeInline from '../patients/send-intake-inline'
import { useConfirm } from '@/components/ui/confirm-dialog'
import { sendReviewRequestForPatientAction } from '../patients/actions'
import BookFromPatientDrawer from './book-from-patient-drawer'
import {
  confirmAppointmentAction,
  cancelAppointmentAction,
  addToWaitlistAction,
  markNoShowAction,
  markCompletedAction,
  setArrivalStateAction,
  rescheduleAppointmentAction,
  sendReminderAction,
  getBookingSlotsAction,
} from './actions'
import { appointmentSourceLabel } from '@/lib/types/appointment-views'
import { cancelNoticeMessage } from '@/lib/cancel-actor'
import { MANUAL_TIME, SlotGrid } from '@/components/appointments/slot-grid'
import { clinicDayStart, clinicTimeValue, clinicWallTimeInstant } from '@/lib/clinic-timezone'
import { clinicDayKey, formatClinicDate } from '@/lib/format-datetime'
import { ACTION_FAILED_MESSAGE, STALE_APP_MESSAGE, isDeploymentSkewError } from '@/lib/deployment-skew'
import type { BookingSlot } from '@/lib/services/booking'

function money(cents: number): string {
  if (cents === 0) return '$0'
  const d = cents / 100
  if (d >= 1000) return `$${(d / 1000).toFixed(1)}k`
  return `$${d.toFixed(0)}`
}

/** "Wednesday, July 1 at 1:00 PM" on the CLINIC's clock — the same clock the
 *  schedule's rows and day headers use, whoever is looking and from where. */
function fmtFull(d: Date, timeZone: string): string {
  return d.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone })
}

function fmtRelative(d: Date | null): string {
  if (!d) return '—'
  const ms = Date.now() - d.getTime()
  const mins = Math.floor(Math.abs(ms) / 60000)
  const fut = ms < 0
  if (mins < 60) return fut ? `in ${mins}m` : `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return fut ? `in ${hrs}h` : `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return fut ? `in ${days}d` : `${days}d ago`
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const STATUS_LABEL: Record<string, string> = {
  scheduled: 'Unconfirmed',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
}
const STATUS_TONE: Record<string, Tone> = {
  scheduled: 'warn',
  confirmed: 'ok',
  completed: 'neutral',
  cancelled: 'urgent',
  no_show: 'urgent',
}
const STATUS_TITLE: Record<string, string> = {
  scheduled: "Hasn't confirmed yet — send a reminder",
  confirmed: 'The patient confirmed this visit',
  completed: 'This visit is done',
  cancelled: 'This visit was cancelled',
  no_show: "The patient didn't show",
}

export default function AppointmentDrawer({
  appointmentId,
  timeZone,
  onClose,
  onCancelled,
}: {
  appointmentId: string
  /** The clinic's IANA zone — every time in here is the practice's clock. */
  timeZone: string
  onClose: () => void
  /** Lets the agenda flip the row to cancelled INSTANTLY (owner-caught
   *  2026-08-12: the row kept its old status until a hard refresh). Called
   *  inside the cancel transition, before the action resolves. */
  onCancelled?: (id: string) => void
}) {
  const router = useRouter()
  const confirm = useConfirm()
  const [detail, setDetail] = useState<AppointmentDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // WHICH action is running — the shared `pending` still disables everything
  // (a safety), but only the CLICKED button gets the spinner; five buttons
  // spinning at once told the user nothing about what they pressed.
  const [activeAction, setActiveAction] = useState<string | null>(null)
  function act(key: string, fn: () => Promise<void>) {
    setActiveAction(key)
    startTransition(async () => {
      try {
        await fn()
      } finally {
        setActiveAction(null)
      }
    })
  }
  const [reschedOpen, setReschedOpen] = useState(false)
  const [rebookOpen, setRebookOpen] = useState(false)
  const toast = useToast()
  // Trap focus in the drawer (it's a hand-rolled role="dialog"). Gated off while
  // a sub-drawer is open — those own their focus trap, so only the top layer
  // captures Tab. Esc stays on the drawer's own handler below.
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(!reschedOpen && !rebookOpen, dialogRef)
  // Slide-in/out motion matched to the shared <Drawer>; ✕ / backdrop / Esc
  // route through requestClose so the exit plays before the parent unmounts.
  const { closing, requestClose } = useDrawerExit(onClose)

  async function loadDetail() {
    // Only a first load shows the skeleton — a refetch (after Send reminder
    // etc.) keeps the populated drawer on screen and swaps data underneath.
    setLoading(detail == null)
    try {
      const res = await fetch(`/api/appointments/${appointmentId}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`Failed to load (${res.status})`)
      const d = await res.json()
      const rehydrated = {
        ...d,
        startTime: new Date(d.startTime),
        endTime: d.endTime ? new Date(d.endTime) : null,
        confirmedAt: d.confirmedAt ? new Date(d.confirmedAt) : null,
        cancelledAt: d.cancelledAt ? new Date(d.cancelledAt) : null,
        createdAt: new Date(d.createdAt),
        reminderLastSentAt: d.reminderLastSentAt ? new Date(d.reminderLastSentAt) : null,
        patient: {
          ...d.patient,
          lastVisitAt: d.patient.lastVisitAt ? new Date(d.patient.lastVisitAt) : null,
        },
        reminders: (d.reminders ?? []).map((r: { sentAt: string; deliveredAt?: string; repliedAt?: string }) => ({
          ...r,
          sentAt: new Date(r.sentAt),
          deliveredAt: r.deliveredAt ? new Date(r.deliveredAt) : null,
          repliedAt: r.repliedAt ? new Date(r.repliedAt) : null,
        })),
        intakeAttached: d.intakeAttached
          ? { ...d.intakeAttached, submittedAt: new Date(d.intakeAttached.submittedAt) }
          : null,
        intakeStatus: d.intakeStatus
          ? { ...d.intakeStatus, at: d.intakeStatus.at ? new Date(d.intakeStatus.at) : null }
          : undefined,
      }
      setDetail(rehydrated as AppointmentDetail)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadDetail()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointmentId])

  // Esc closes the drawer (parity with the shared Drawer primitive). Skip when
  // a sub-drawer is open so Esc dismisses that first.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !reschedOpen && !rebookOpen) requestClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [requestClose, reschedOpen, rebookOpen])

  function refresh() {
    router.refresh()
    onClose()
  }

  // Routed to the app-shell ToastProvider (components/ui/toast.tsx): it
  // survives the drawer unmounting, which is exactly when most of these fire.
  function flash(msg: string, tone: 'ok' | 'urgent' = 'ok') {
    toast(msg, { tone })
  }

  function onConfirm() {
    act('confirm', async () => {
      await confirmAppointmentAction(appointmentId)
      flash('Confirmed.')
      router.refresh()
      onClose()
    })
  }

  async function onCancel() {
    // The dialog says what the cancel will actually SEND (an email with a
    // rebook link / nothing, and why) — derived server-side from the same two
    // facts the service branches on, never a fixed "will not be notified".
    if (
      !(await confirm({
        title: 'Cancel this appointment?',
        message: detail
          ? cancelNoticeMessage(detail.cancelNotice, detail.patient.fullName.split(' ')[0] ?? '')
          : undefined,
        confirmLabel: 'Cancel appointment',
        danger: true,
      }))
    )
      return
    act('cancel', async () => {
      // Optimistic FIRST — the row flips before the network round-trip.
      onCancelled?.(appointmentId)
      await cancelAppointmentAction(appointmentId)
      flash('Cancelled.')
      // Close BEFORE refresh: refreshing under an open drawer that then
      // unmounts mid-payload is the race that left the list stale.
      onClose()
      router.refresh()
    })
  }

  async function onNoShow() {
    if (!(await confirm({ title: 'Mark as no-show?', confirmLabel: 'Mark no-show', danger: true }))) return
    act('noshow', async () => {
      await markNoShowAction(appointmentId)
      flash('Marked no-show.')
      refresh()
    })
  }

  function onComplete() {
    act('complete', async () => {
      // Never bare-await a server action: a redeploy under this tab makes
      // Next THROW, and "Mark completed" would spin forever.
      let r: Awaited<ReturnType<typeof markCompletedAction>>
      try {
        r = await markCompletedAction(appointmentId)
      } catch (err) {
        flash(isDeploymentSkewError(err) ? STALE_APP_MESSAGE : "Couldn't mark that visit done — please try again.", 'urgent')
        return
      }
      const done = r.reviewSent ? 'Marked completed — review request sent.' : 'Marked completed.'
      if (r.nextVisitBooked !== false) {
        flash(done)
        refresh()
        return
      }
      // Nothing is on the books after this visit: STAY HERE. The drawer
      // re-reads itself as completed and its footer now leads to "Book their
      // next visit", seeded on the patient's recall — the desk marks the
      // cleaning done and books the next one in the same breath, instead of
      // the drawer closing and the door living on a row nobody reopens.
      flash(`${done} Nothing is booked after this one yet.`)
      router.refresh()
      await loadDetail()
    })
  }

  function onArrival(state: 'arrived' | 'seated' | 'reset') {
    act(`arrival-${state}`, async () => {
      const r = await setArrivalStateAction(appointmentId, state)
      flash(
        r.ok
          ? state === 'arrived'
            ? 'Marked arrived — they’re in the waiting room.'
            : state === 'seated'
              ? 'Seated.'
              : 'Check-in cleared.'
          : r.error,
        r.ok ? 'ok' : 'urgent',
      )
      refresh()
    })
  }

  function onFastPass() {
    act('fastpass', async () => {
      const r = await addToWaitlistAction(appointmentId)
      flash(
        r.ok
          ? 'On the fast-pass list — they’ll get first dibs when an earlier slot frees up.'
          : (r.error ?? 'Could not add to the fast-pass list.'),
        r.ok ? 'ok' : 'urgent',
      )
      router.refresh()
    })
  }

  function onRequestReview() {
    if (!detail) return
    const patientId = detail.patient.id
    act('review', async () => {
      const r = await sendReviewRequestForPatientAction(patientId)
      // The service enforces every guard (no email, opted out, no platforms
      // configured, within the rate-limit window) — surface its message verbatim.
      flash(r.ok ? 'Review request sent.' : r.error, r.ok ? 'ok' : 'urgent')
    })
  }

  function onSendReminder() {
    act('reminder', async () => {
      const r = await sendReminderAction(appointmentId, 'email')
      flash(
        'ok' in r && r.ok === true ? 'Reminder sent.' : 'error' in r ? r.error : 'Failed',
        'ok' in r && r.ok === true ? 'ok' : 'urgent',
      )
      router.refresh()
      // Re-fetch the drawer payload so the new reminder log entry shows
      // up in the activity stripe without a close+reopen cycle.
      await loadDetail()
    })
  }

  const isScheduled = detail?.status === 'scheduled'
  const isOpenState = detail?.status === 'scheduled' || detail?.status === 'confirmed'
  const isPastOpen = !!detail && isOpenState && detail.startTime < new Date()
  // Cancelled / no-show rows are recovery candidates — lead with "Rebook".
  const isRecoverable = detail?.status === 'cancelled' || detail?.status === 'no_show'

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end bg-[color:var(--color-ink-900)]/30 backdrop-blur-[2px] drawer-backdrop-enter ${closing ? 'is-closing' : ''}`}
      onClick={requestClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Appointment"
        onClick={(e) => e.stopPropagation()}
        className={`drawer-enter-right ${closing ? 'is-closing' : ''} bg-[color:var(--color-surface-2)] w-full sm:w-[480px] h-full overflow-y-auto rounded-l-[var(--r-lg)] shadow-[var(--shadow-modal)] flex flex-col`}
      >
        <div className="sticky top-0 z-10 bg-[color:var(--color-surface-2)]/95 backdrop-blur px-5 py-3 border-b border-[color:var(--color-hairline)] flex items-center justify-between">
          <h2 className="text-[14px] font-medium text-gray-900 dark:text-gray-100">Appointment</h2>
          <button
            onClick={requestClose}
            title="Close (Esc)"
            aria-label="Close"
            className="p-1.5 rounded-[var(--r-sm)] text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:text-gray-200 dark:hover:bg-gray-800 transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 6l12 12M6 18L18 6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {loading && !detail ? (
          // Shaped like the payload (identity, pill row, 2x2 stat well,
          // action row) so the drawer doesn't pop from a string to a page.
          <div className="px-5 py-5 space-y-4" aria-busy="true" aria-label="Loading visit">
            <div className="space-y-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-3.5 w-56" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-28 rounded-[var(--r-sm)]" />
              <Skeleton className="h-9 w-24 rounded-[var(--r-sm)]" />
              <Skeleton className="h-9 w-24 rounded-[var(--r-sm)]" />
            </div>
          </div>
        ) : error ? (
          <div className="px-5 py-10 text-center text-sm text-rose-600 dark:text-rose-400">{error}</div>
        ) : detail ? (
          <div className="flex-1 flex flex-col">
            <div className="px-5 py-5 space-y-4">
              {/* ── Identity header ──────────────────────────────────── */}
              <div>
                <Link
                  href={`/patients/${detail.patient.id}`}
                  className="text-xl font-bold tracking-tight text-gray-900 dark:text-gray-100 hover:underline"
                >
                  {detail.patient.fullName}
                </Link>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <StatusPill tone={STATUS_TONE[detail.status] ?? 'neutral'} title={STATUS_TITLE[detail.status]}>
                    {STATUS_LABEL[detail.status] ?? detail.status}
                  </StatusPill>
                  <GlyphCluster glyphs={appointmentFlagGlyphs({ ...detail.flags, medicalAlert: !!detail.intakeAlerts })} cap={Infinity} />
                </div>
                {/* Tags are now editable in place — apply "VIP"/"anxious"/a
                    recare flag while you're looking at the visit; it flows into
                    the targeting loop (view → audience → campaign). */}
                <div className="mt-1.5">
                  <PatientTagControl patientId={detail.patient.id} initialTags={detail.tags} />
                </div>
              </div>

              {/* ── Appointment facts ────────────────────────────────── */}
              <div className="space-y-1 text-sm">
                <p className="text-gray-800 dark:text-gray-100 font-medium capitalize">{detail.type.replace(/_/g, ' ')}</p>
                <p className="text-gray-700 dark:text-gray-200">{fmtFull(detail.startTime, timeZone)}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {detail.durationMinutes ? `${detail.durationMinutes} min` : 'length not set'}
                  {detail.providerName && ` · with ${detail.providerName}`}
                  {detail.locationName && ` · at ${detail.locationName}`}
                </p>
                {/* Actor trail: a cancelled visit says WHO cancelled it, so the
                    front desk never has to reconstruct it from memory. */}
                {detail.status === 'cancelled' && detail.cancelledSummary && (
                  <p className="text-xs font-medium text-rose-700 dark:text-rose-300">
                    {detail.cancelledSummary.charAt(0).toUpperCase() + detail.cancelledSummary.slice(1)}
                    {detail.cancelledAt ? ` · ${fmtRelative(detail.cancelledAt)}` : ''}
                  </p>
                )}
                {detail.deposit && (
                  <div className="pt-1">
                    {/* A refunded deposit KEEPS status 'paid' by design (the
                        reconciliation list needs the row), so "deposit paid"
                        alone would tell the front desk to post money that has
                        already gone back. Same three states as the row on
                        Payments → Online. */}
                    {detail.deposit.status === 'paid' && detail.deposit.refundedAmountCents > 0 ? (
                      detail.deposit.refundedAmountCents >= detail.deposit.amountCents ? (
                        <StatusPill
                          tone="neutral"
                          title="Refunded in Stripe — nothing is credited toward this visit; reverse it on the PMS ledger."
                        >
                          {money(detail.deposit.amountCents)} deposit refunded
                        </StatusPill>
                      ) : (
                        <StatusPill
                          tone="warn"
                          title="Part of this deposit was refunded in Stripe — only what is left is credited toward the visit; reverse the rest on the PMS ledger."
                        >
                          {money(detail.deposit.amountCents - detail.deposit.refundedAmountCents)} deposit left
                          {' · '}
                          {money(detail.deposit.refundedAmountCents)} refunded
                        </StatusPill>
                      )
                    ) : detail.deposit.status === 'paid' ? (
                      <StatusPill
                        tone="ok"
                        title="Collected at online booking — credited toward this visit; post it to your PMS ledger (Shop → Payments)."
                      >
                        {money(detail.deposit.amountCents)} deposit paid
                      </StatusPill>
                    ) : (
                      <StatusPill
                        tone="warn"
                        title="The patient booked but hasn't completed the deposit payment — the visit stands either way."
                      >
                        {money(detail.deposit.amountCents)} deposit pending
                      </StatusPill>
                    )}
                  </div>
                )}
              </div>

              {/* ── Context stats ────────────────────────────────────── */}
              <div className="grid grid-cols-2 gap-3 v2-well p-3">
                <Stat label="Last visit" value={fmtRelative(detail.patient.lastVisitAt)} />
                <Stat label="Balance" value={money(detail.patient.outstandingBalanceCents)} tone={detail.patient.outstandingBalanceCents > 0 ? 'warn' : 'ok'} />
                <Stat label="Shop purchases" value={money(detail.patient.lifetimeValueCents)} />
                <Stat label="Total bookings" value={String(detail.patient.totalBookings)} />
              </div>

              {/* ── Quick add a follow-up for this patient ───────────── */}
              <FollowupQuickAdd
                patientId={detail.patient.id}
                patientFirstName={detail.patient.fullName.split(' ')[0] ?? 'this patient'}
                onDone={(msg) => flash(msg)}
              />

              {/* ── In-office flow (today's live visits): arrived → seated ── */}
              {(detail.status === 'scheduled' || detail.status === 'confirmed') &&
                clinicDayKey(new Date(detail.startTime), timeZone) === clinicDayKey(new Date(), timeZone) && (
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[color:var(--color-hairline)]">
                    <span className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold">
                      In office
                    </span>
                    {detail.seatedAt ? (
                      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        🪑 In the chair
                      </span>
                    ) : detail.arrivedAt ? (
                      <>
                        <span className="text-xs font-medium text-violet-700 dark:text-violet-300">
                          🚪 In the waiting room
                        </span>
                        <ActionButton variant="secondary" size="sm" onClick={() => onArrival('seated')} pending={activeAction === 'arrival-seated'} disabled={pending}>
                          Seat patient
                        </ActionButton>
                      </>
                    ) : (
                      <ActionButton variant="secondary" size="sm" onClick={() => onArrival('arrived')} pending={activeAction === 'arrival-arrived'} disabled={pending}>
                        Patient arrived
                      </ActionButton>
                    )}
                    {(detail.arrivedAt || detail.seatedAt) && (
                      <button
                        type="button"
                        onClick={() => onArrival('reset')}
                        disabled={pending}
                        className="text-xs font-medium text-gray-500 dark:text-gray-400 underline underline-offset-2 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-50"
                      >
                        undo
                      </button>
                    )}
                  </div>
                )}

              {/* ── Destructive actions — separated, never beside primary ── */}
              {isOpenState && (
                <div className="flex flex-wrap gap-2 pt-3 border-t border-[color:var(--color-hairline)]">
                  {isPastOpen && (
                    <ActionButton variant="danger" size="sm" onClick={onNoShow} pending={activeAction === 'noshow'} disabled={pending}>
                      Mark no-show
                    </ActionButton>
                  )}
                  <ActionButton variant="danger" size="sm" onClick={onCancel} pending={activeAction === 'cancel'} disabled={pending}>
                    Cancel appointment
                  </ActionButton>
                </div>
              )}

              {detail.notes && (
                <div className="pt-3 border-t border-[color:var(--color-hairline)]">
                  <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold mb-1">Notes</p>
                  <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap">{detail.notes}</p>
                </div>
              )}

              {/* Reminder activity */}
              <div className="pt-3 border-t border-[color:var(--color-hairline)]">
                <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold mb-2">Reminder activity</p>
                {detail.reminders.length === 0 ? (
                  <p className="text-xs text-gray-500 dark:text-gray-400 italic">
                    No reminders sent yet for this appointment.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {detail.reminders.map((r) => (
                      <li key={r.id} className="text-xs text-gray-700 dark:text-gray-300">
                        <span className="font-medium uppercase tracking-wider text-xs text-gray-500 dark:text-gray-400">
                          {r.channel}
                        </span>{' '}
                        sent {fmtRelative(r.sentAt)}
                        {r.sentByName && <> by {r.sentByName}</>}
                        {r.repliedAt && (
                          <span className="text-emerald-700 dark:text-emerald-300"> · patient replied {fmtRelative(r.repliedAt)}</span>
                        )}
                        {r.replyBody && <p className="ml-4 mt-0.5 text-sm italic text-gray-800 dark:text-gray-100">&ldquo;{r.replyBody}&rdquo;</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Intake attached — hidden while the Intake Forms door is closed and
                  nothing is on file (law 1: the send would only be refused). */}
              {(detail.intakeOpen || detail.intakeAttached || detail.intakeAlerts) && (
              <div className="pt-3 border-t border-[color:var(--color-hairline)]">
                <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold mb-2">Intake</p>
                {/* The chair read (ML-27): what the provider must know before
                    treating, from the cached pre-visit summary of the
                    patient's newest intake. Verify against the form itself. */}
                {detail.intakeAlerts && (
                  <div className="mb-2">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">Heads-up from their intake form</p>
                    <ul className="mt-1 space-y-1" aria-label="Medical alerts from the intake form">
                      {detail.intakeAlerts.alerts.map((a, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-sm text-amber-800 dark:text-amber-200">
                          <span aria-hidden="true" className="mt-0.5">⚠️</span>
                          <span>{a}</span>
                        </li>
                      ))}
                    </ul>
                    {detail.intakeAlerts.submissionId !== detail.intakeAttached?.id && (
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        AI-read from the form —{' '}
                        <Link href={`/intake-forms/submissions/${detail.intakeAlerts.submissionId}`} className="text-teal-700 dark:text-teal-400 hover:underline">
                          check the answers
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                )}
                {detail.intakeStatus?.kind === 'on_file' && detail.intakeStatus.at && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
                    On file since {formatClinicDate(detail.intakeStatus.at, timeZone)}
                  </p>
                )}
                {detail.intakeAttached && detail.intakeStatus?.kind !== 'requested' && detail.intakeStatus?.kind !== 'due' ? (
                  <p className="text-sm text-gray-700 dark:text-gray-200">
                    {detail.intakeAttached.formTitle} · submitted {fmtRelative(detail.intakeAttached.submittedAt)}
                    {' · '}
                    <Link href={`/intake-forms/submissions/${detail.intakeAttached.id}`} className="text-teal-700 dark:text-teal-400 hover:underline">View</Link>
                  </p>
                ) : (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {detail.intakeStatus?.kind === 'requested' && detail.intakeStatus.at
                      ? `Requested ${fmtRelative(detail.intakeStatus.at)} — nothing back yet.`
                      : detail.intakeStatus?.kind === 'due'
                        ? 'Due — not sent yet.'
                        : 'No intake on file for this patient yet.'}{' '}
                    <SendIntakeInline
                      patientId={detail.patient.id}
                      label="Send the form"
                      className="underline text-amber-800 dark:text-amber-200 hover:opacity-80 disabled:opacity-50"
                    />
                    .
                  </p>
                )}
              </div>
              )}

              {/* Source / created */}
              <div className="pt-3 border-t border-[color:var(--color-hairline)]">
                <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold mb-1">Booking source</p>
                <p className="text-xs text-gray-700 dark:text-gray-200">
                  {detail.source
                    ? `via ${appointmentSourceLabel(detail.source)}`
                    : 'no source recorded'}{' '}
                  · created {fmtRelative(detail.createdAt)}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {/* ── Sticky action footer — the shared Drawer's slot recipe: the
            one-primary ladder stays reachable while the activity log
            scrolls. In-office + destructive rows stay in-flow (destructive
            never sits beside the primary). */}
        {detail && !error && (
          <div className="sticky bottom-0 z-10 bg-[color:var(--color-surface-2)]/95 backdrop-blur border-t border-[color:var(--color-hairline)] px-5 py-3">
            <div className="flex flex-wrap gap-2">
                {isRecoverable ? (
                  <ActionButton variant="primary" size="sm" onClick={() => setRebookOpen(true)} disabled={pending}>
                    Rebook patient
                  </ActionButton>
                ) : isScheduled ? (
                  <ActionButton variant="primary" size="sm" onClick={onConfirm} pending={activeAction === 'confirm'} disabled={pending}>
                    Mark confirmed
                  </ActionButton>
                ) : detail.status === 'completed' ? (
                  // The visit's done — the natural next step is asking for a review.
                  <ActionButton variant="primary" size="sm" onClick={onRequestReview} pending={activeAction === 'review'} disabled={pending}>
                    Request review
                  </ActionButton>
                ) : (
                  // Confirmed: the gentler "see you soon" variant (its own
                  // copy + switch in the Emails hub). The action used to refuse
                  // every confirmed visit outright, so this primary could only
                  // ever flash an error — sendReminderAction now allows it.
                  <ActionButton variant="primary" size="sm" onClick={onSendReminder} pending={activeAction === 'reminder'} disabled={pending}>
                    Send a see-you-soon note
                  </ActionButton>
                )}
                {/* The visit is done and NOTHING is on the books after it —
                    the hygiene reappointment is the number every PMS reports
                    and the door no screen offered. Seeded on the patient's
                    recall interval (lib/next-visit.ts). Only a known-false
                    reads as a door: an unreadable check stays quiet. */}
                {detail.status === 'completed' && detail.nextVisitBooked === false && (
                  <ActionButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setRebookOpen(true)}
                    disabled={pending}
                    title="Nothing is booked after this visit — open the next one on their recall date."
                  >
                    Book their next visit
                  </ActionButton>
                )}
                {/* When scheduled, "Send reminder" is a secondary verb (the
                    primary is "Mark confirmed"). */}
                {isScheduled && (
                  <ActionButton variant="secondary" size="sm" onClick={onSendReminder} pending={activeAction === 'reminder'} disabled={pending}>
                    Send reminder email
                  </ActionButton>
                )}
                {detail.status !== 'completed' && detail.status !== 'cancelled' && (
                  <ActionButton variant="secondary" size="sm" onClick={() => setReschedOpen(true)} disabled={pending}>
                    Reschedule
                  </ActionButton>
                )}
                {/* Fast-pass: patient wants an EARLIER time — put them on the
                    list; a cancellation matching this visit's type/provider
                    offers them the slot by one-click email. */}
                {(detail.status === 'scheduled' || detail.status === 'confirmed') &&
                  new Date(detail.startTime).getTime() > Date.now() && (
                    <ActionButton variant="secondary" size="sm" onClick={onFastPass} pending={activeAction === 'fastpass'} disabled={pending}>
                      Wants earlier · fast-pass
                    </ActionButton>
                  )}
                {isPastOpen && (
                  <ActionButton variant="secondary" size="sm" onClick={onComplete} pending={activeAction === 'complete'} disabled={pending}>
                    Mark completed
                  </ActionButton>
                )}
            </div>
          </div>
        )}

        {reschedOpen && detail && (
          <RescheduleSubDrawer
            timeZone={timeZone}
            detail={detail}
            onClose={() => setReschedOpen(false)}
            // Say where it went. A visit used to move and the drawer simply
            // closed — the desk had to find the new row to know it had worked.
            onDone={(movedTo) => {
              flash(`Moved to ${fmtFull(movedTo, timeZone)}.`)
              refresh()
            }}
          />
        )}

        {rebookOpen && detail && (
          <BookFromPatientDrawer
            patientId={detail.patient.id}
            patientName={detail.patient.fullName}
            defaultType={detail.type}
            // A completed visit's "next one" opens on the recall day; a
            // cancelled / no-show rebook keeps the drawer's own default.
            defaultDate={detail.status === 'completed' ? detail.nextVisitDateKey : null}
            onClose={() => { setRebookOpen(false); refresh() }}
          />
        )}

      </div>
    </div>
  )
}

function Stat({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: 'neutral' | 'ok' | 'warn'
}) {
  const valueClass =
    tone === 'warn'
      ? 'text-amber-700 dark:text-amber-300'
      : tone === 'ok'
        ? 'text-emerald-700 dark:text-emerald-300'
        : 'text-gray-800 dark:text-gray-100'
  return (
    <div>
      <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold">{label}</p>
      <p className={`text-sm font-semibold font-mono-num tabular-nums ${valueClass}`}>{value}</p>
    </div>
  )
}

function RescheduleSubDrawer({
  detail,
  timeZone,
  onClose,
  onDone,
}: {
  detail: AppointmentDetail
  timeZone: string
  onClose: () => void
  /** Called with the visit's NEW start once the move is saved. */
  onDone: (movedTo: Date) => void
}) {
  const subRef = useRef<HTMLDivElement>(null)
  useFocusTrap(true, subRef, { onEscape: onClose })
  // Seed from the visit being MOVED (its own local day, its own time) — every
  // reschedule used to start at tomorrow-09:00 and make the user undo a
  // wrong default. A visit already in the past falls back to tomorrow.
  const startsAhead = new Date(detail.startTime).getTime() > Date.now()
  // The CLINIC's day and the clinic's time: the slot action reads the date as
  // a day on the practice's calendar, so a seed taken from the viewer's clock
  // opened the wrong day for anyone in another timezone (an evening visit, an
  // owner travelling).
  const [dateStr, setDateStr] = useState(() =>
    clinicDayKey(startsAhead ? new Date(detail.startTime) : clinicDayStart(new Date(), timeZone, 1), timeZone),
  )
  // The grid for the chosen day — the moving visit's OWN slot is excluded
  // server-side (it must not count as taken against itself) and the length
  // checked is the visit's real one, resolved from the row by the action.
  const [slots, setSlots] = useState<BookingSlot[]>([])
  const [slotsPending, setSlotsPending] = useState(true)
  const [slotsError, setSlotsError] = useState<string | null>(null)
  // The visit's current start, preselected when it still sits on the grid
  // ("keep the time, change the day" is the common move).
  const [selectedTime, setSelectedTime] = useState<string>(() =>
    startsAhead ? new Date(detail.startTime).toISOString() : '',
  )
  const [manualTime, setManualTime] = useState(() =>
    startsAhead ? clinicTimeValue(new Date(detail.startTime), timeZone) : '09:00',
  )
  const [notify, setNotify] = useState(true)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setSlotsPending(true)
    setSlotsError(null)
    // Promise chain + catch, never a bare await: a redeploy under this tab
    // makes Next throw, and the grid would sit on its skeleton forever.
    getBookingSlotsAction(dateStr, undefined, detail.id)
      .then((next) => {
        if (!alive) return
        setSlots(next)
        // Keep a chosen slot only while it is still open on this day.
        setSelectedTime((cur) =>
          cur === MANUAL_TIME || next.some((s) => s.startIso === cur && s.available) ? cur : '',
        )
      })
      .catch((err) => {
        if (!alive) return
        setSlots([])
        setSlotsError(isDeploymentSkewError(err) ? STALE_APP_MESSAGE : 'Could not load open times — pick a custom time or try again.')
      })
      .finally(() => {
        if (alive) setSlotsPending(false)
      })
    return () => {
      alive = false
    }
  }, [dateStr, detail.id])

  function submit() {
    setError(null)
    let startIso: string
    if (selectedTime === MANUAL_TIME) {
      // Custom time: the date + the typed time on the CLINIC's clock, like
      // every chip above it. The server's duration-aware guard still rules.
      const at = clinicWallTimeInstant(dateStr, manualTime, timeZone)
      if (!at) { setError('Pick a valid date + time'); return }
      startIso = at.toISOString()
    } else if (selectedTime) {
      startIso = selectedTime
    } else {
      setError('Pick an open time, or choose "Custom time".')
      return
    }
    startTransition(async () => {
      try {
        const r = await rescheduleAppointmentAction({
          appointmentId: detail.id,
          newStartTime: startIso,
          notifyPatient: notify,
        })
        if ('ok' in r && r.ok === true) {
          onDone(new Date(startIso))
        } else if ('error' in r) {
          setError(r.error)
        }
      } catch (err) {
        setError(isDeploymentSkewError(err) ? STALE_APP_MESSAGE : ACTION_FAILED_MESSAGE)
      }
    })
  }

  return (
    <div
      ref={subRef}
      role="dialog"
      aria-modal="true"
      aria-label="Reschedule appointment"
      // FIXED to the drawer's own box and ABOVE its sticky header and footer
      // (both z-10). It used to be `absolute inset-0` with no z-index inside a
      // drawer that is not a positioned ancestor: it spread across the whole
      // page and sat UNDER the header and the action row, so "← Back" and
      // "Confirm reschedule" could not be pressed.
      className="fixed inset-y-0 right-0 z-20 w-full sm:w-[480px] bg-[color:var(--color-surface-2)] rounded-l-[var(--r-lg)] flex flex-col overflow-y-auto"
    >
      <div className="px-5 py-4 border-b border-[color:var(--color-hairline)] flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Reschedule</h3>
        <button onClick={onClose} className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">← Back</button>
      </div>
      <div className="px-5 py-5 space-y-3 flex-1">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Moves <strong>{detail.patient.fullName}</strong> from{' '}
          <strong>{fmtFull(detail.startTime, timeZone)}</strong> to a new time. The old time stays on file, marked cancelled.
        </p>
        <label className="block">
          <span className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold">New date</span>
          <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} className="form-input w-full mt-1 text-sm" />
        </label>
        <div>
          <span className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 font-semibold">
            New time
            {detail.durationMinutes ? (
              <span className="normal-case tracking-normal font-normal text-gray-500 dark:text-gray-400"> · open for {detail.durationMinutes} min</span>
            ) : null}
          </span>
          <SlotGrid
            slots={slots}
            pending={slotsPending}
            selected={selectedTime}
            onSelect={setSelectedTime}
            manualTime={manualTime}
            onManualTimeChange={setManualTime}
            emptyMessage="No open times for this day at this visit's length."
          />
          {slotsError && <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">{slotsError}</p>}
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="form-checkbox" />
          Notify patient via email
        </label>
        {error && <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
      </div>
      <div className="px-5 py-4 border-t border-[color:var(--color-hairline)] flex justify-end gap-2">
        <ActionButton variant="secondary" size="sm" onClick={onClose} disabled={pending}>
          Cancel
        </ActionButton>
        <ActionButton variant="primary" size="sm" onClick={submit} pending={pending}>
          Confirm reschedule
        </ActionButton>
      </div>
    </div>
  )
}
