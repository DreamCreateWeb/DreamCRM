import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
const { bulkStatusMock, bulkFollowupMock, markCompletedMock } = vi.hoisted(() => ({
  bulkStatusMock: vi.fn(async () => ({ ok: true, updated: 2, skipped: 0 })),
  bulkFollowupMock: vi.fn(),
  markCompletedMock: vi.fn(async (_id: string) => ({ ok: true, reviewSent: true })),
}))
vi.mock('@/app/(default)/appointments/actions', () => ({
  confirmAppointmentAction: vi.fn(async () => ({ ok: true })),
  markCompletedAction: (id: string) => markCompletedMock(id),
  bulkSendRemindersAction: vi.fn(async () => ({ attempted: 0, sent: 0, skipped: 0, errors: [] })),
  bulkSetAppointmentStatusAction: bulkStatusMock,
  bulkCreateFollowupsForPatientsAction: bulkFollowupMock,
}))
vi.mock('@/app/(default)/appointments/appointment-drawer', () => ({
  default: () => null,
}))
vi.mock('@/app/(default)/appointments/new-booking-drawer', () => ({
  default: ({
    onClose,
    initialPatientId,
    defaultDate,
    defaultType,
  }: {
    onClose: () => void
    initialPatientId?: string | null
    defaultDate?: string | null
    defaultType?: string | null
  }) => (
    <div data-testid="new-booking-drawer">
      seed:{initialPatientId ?? '-'}:{defaultDate ?? '-'}:{defaultType ?? '-'}
      <button onClick={onClose}>close-drawer</button>
    </div>
  ),
}))

import AgendaView from '@/app/(default)/appointments/agenda-view'
import type {
  AppointmentRow,
  AppointmentDayGroup,
  AppointmentListFilters,
  AppointmentFilterMeta,
} from '@/lib/services/appointments'

const baseMeta: AppointmentFilterMeta = { providers: [], sources: [] }
const baseFilters: AppointmentListFilters = { window: 'next_14d', attention: [] }

function makeRow(overrides: Partial<AppointmentRow> = {}): AppointmentRow {
  return {
    id: 'a1',
    patientId: 'p1',
    patientName: 'Mia Hayes',
    patientLifecycle: 'active',
    startTime: new Date('2026-05-21T09:00:00Z'),
    endTime: new Date('2026-05-21T09:30:00Z'),
    durationMinutes: 30,
    type: 'cleaning',
    status: 'scheduled',
    source: 'booking_widget',
    notes: null,
    providerId: null,
    providerName: null,
    locationName: null,
    confirmedAt: null,
    cancelledAt: null,
    arrivedAt: null,
    seatedAt: null,
    reminderLastSentAt: null,
    createdAt: new Date('2026-05-10T12:00:00Z'),
    flags: {
      newPatient: false,
      birthdayThisWeek: false,
      hasOutstandingBalance: false,
      missingIntakeBeforeAppt: false,
      unconfirmedNext48h: false,
      lapsedReturning: false,
      optedOut: false,
      reminderSentRecently: false,
      bookedJustNow: false,
      rescheduled: false,
    },
    agingLevel: 'none',
    needsRebooking: false,
    nextVisitBooked: false,
    tags: [],
    ...overrides,
  }
}

describe('AgendaView', () => {
  it('renders the empty-state copy when no groups match', () => {
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText(/No appointments in this window/)).toBeInTheDocument()
  })

  it('the "Needs intake" chip hides while the Intake Forms door is closed (law 1, verification round 2)', () => {
    const { unmount } = render(<AgendaView timeZone="America/Chicago" groups={[]} meta={baseMeta} filters={baseFilters} orgName="Acme Dental" intakeOpen={false} />)
    expect(screen.queryByText('📝 Needs intake')).toBeNull()
    unmount()
    render(<AgendaView timeZone="America/Chicago" groups={[]} meta={baseMeta} filters={baseFilters} orgName="Acme Dental" />)
    expect(screen.getByText('📝 Needs intake')).toBeInTheDocument()
  })

  it('renders contextual empty-state copy for the "Unconfirmed" filter', () => {
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[]}
        meta={baseMeta}
        filters={{ ...baseFilters, attention: ['unconfirmed'] }}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText(/No unconfirmed appointments — nice/)).toBeInTheDocument()
  })

  it('renders contextual empty-state copy for the "Cancelled" filter', () => {
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[]}
        meta={baseMeta}
        filters={{ ...baseFilters, attention: ['cancelled'] }}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText(/No cancellations to recover from/)).toBeInTheDocument()
  })

  it('renders contextual empty-state copy for the "Lapsed rebooking" filter', () => {
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[]}
        meta={baseMeta}
        filters={{ ...baseFilters, attention: ['lapsed_rebooking'] }}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText(/No lapsed-patient rebookings/)).toBeInTheDocument()
  })

  it('renders a row per appointment with patient name, type, and status pill', () => {
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [
        makeRow({ id: 'a1', patientName: 'Mia Hayes', status: 'confirmed', type: 'cleaning' }),
        makeRow({
          id: 'a2',
          patientName: 'Liam Brooks',
          status: 'scheduled',
          type: 'checkup',
          startTime: new Date('2026-05-21T10:00:00Z'),
          endTime: new Date('2026-05-21T10:30:00Z'),
          flags: {
            newPatient: true,
            birthdayThisWeek: false,
            hasOutstandingBalance: false,
            missingIntakeBeforeAppt: true,
            unconfirmedNext48h: true,
            lapsedReturning: false,
            optedOut: false,
            reminderSentRecently: false,
            bookedJustNow: false,
            rescheduled: false,
          },
        }),
      ],
      totals: { booked: 2, confirmed: 1, unconfirmed: 1 },
    }
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[group]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText('Mia Hayes')).toBeInTheDocument()
    expect(screen.getByText('Liam Brooks')).toBeInTheDocument()
    expect(screen.getByText('cleaning')).toBeInTheDocument()
    expect(screen.getByText('checkup')).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    // "Unconfirmed" appears in both the filter chip + the row status pill
    expect(screen.getAllByText('Unconfirmed').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByLabelText('New patient')).toBeInTheDocument()
    expect(screen.getByLabelText(/Missing intake form before this visit/)).toBeInTheDocument()
  })

  it('renders the source dropdown only when the org has booking-source data', () => {
    const empty = { date: new Date('2026-05-21T00:00:00Z'), label: 'Wed May 21', rows: [makeRow()], totals: { booked: 1, confirmed: 0, unconfirmed: 1 } }
    const { rerender } = render(
      <AgendaView timeZone="America/Chicago"
        groups={[empty]}
        meta={{ providers: [], sources: [] }}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    // No source data → no dropdown
    expect(screen.queryByText(/Any source/)).not.toBeInTheDocument()
    rerender(
      <AgendaView timeZone="America/Chicago"
        groups={[empty]}
        meta={{ providers: [], sources: ['booking_widget', 'manual'] }}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText('Any source')).toBeInTheDocument()
    expect(screen.getByText('Public booking widget')).toBeInTheDocument()
    expect(screen.getByText('Front desk (manual)')).toBeInTheDocument()
  })

  it('shows the day sub-header with booked count + still-need-confirm count', () => {
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Today · Tue May 21',
      rows: [
        makeRow({ id: 'a1', status: 'confirmed' }),
        makeRow({ id: 'a2', status: 'scheduled' }),
        makeRow({ id: 'a3', status: 'scheduled' }),
      ],
      totals: { booked: 3, confirmed: 1, unconfirmed: 2 },
    }
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[group]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText(/Today · Tue May 21/)).toBeInTheDocument()
    expect(screen.getByText(/3 booked · 1 confirmed · 2 still need a text/)).toBeInTheDocument()
  })

  it('shows the inline Confirm button only on a future scheduled row (not confirmed)', () => {
    // Confirm is for upcoming unconfirmed visits — use a future time so the row
    // isn't treated as a past-open "Mark done" candidate.
    const future = new Date(Date.now() + 3 * 86_400_000)
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [
        makeRow({ id: 'a1', status: 'confirmed', startTime: future, endTime: future }),
        makeRow({ id: 'a2', patientName: 'Liam Brooks', status: 'scheduled', startTime: future, endTime: future }),
      ],
      totals: { booked: 2, confirmed: 1, unconfirmed: 1 },
    }
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[group]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    const confirmButtons = screen.getAllByRole('button', { name: /^Confirm$/ })
    expect(confirmButtons).toHaveLength(1)
  })

  it('shows "Mark done" on a past open visit instead of Confirm', () => {
    // A scheduled visit whose start time has passed is the one that needs
    // marking done (which fires the review request) — not confirming.
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [makeRow({ id: 'a1', status: 'scheduled', startTime: new Date('2026-05-21T09:00:00Z') })],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    }
    render(
      <AgendaView timeZone="America/Chicago" groups={[group]} meta={baseMeta} filters={baseFilters} orgName="Acme Dental" />,
    )
    expect(screen.getByRole('button', { name: /Mark done/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Confirm$/ })).not.toBeInTheDocument()
  })

  it('shows the staff/provider name when provided on the row', () => {
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [makeRow({ providerName: 'Dr. Jordan Reyes' })],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    }
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[group]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    expect(screen.getByText(/· with Dr\. Jordan Reyes/)).toBeInTheDocument()
  })

  it('"+ New booking" opens the booking drawer (header + empty state)', () => {
    // Header button with rows present
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [makeRow({ id: 'nb1', patientName: 'Mia Hayes' })],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    }
    const { unmount } = render(
      <AgendaView timeZone="America/Chicago" groups={[group]} meta={baseMeta} filters={baseFilters} orgName="Acme" />,
    )
    expect(screen.queryByTestId('new-booking-drawer')).toBeNull()
    fireEvent.click(screen.getAllByText('+ New booking')[0])
    expect(screen.getByTestId('new-booking-drawer')).toBeTruthy()
    fireEvent.click(screen.getByText('close-drawer'))
    expect(screen.queryByTestId('new-booking-drawer')).toBeNull()
    unmount()

    // Empty-state CTA opens it too
    render(<AgendaView timeZone="America/Chicago" groups={[]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getAllByText('+ New booking')[0])
    expect(screen.getByTestId('new-booking-drawer')).toBeTruthy()
  })

  it('selecting a row reveals the sticky bulk-send bar', () => {
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [makeRow()],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    }
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[group]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme Dental"
      />,
    )
    expect(screen.queryByText(/1 selected/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Select Mia Hayes'))
    expect(screen.getByText(/1 selected/)).toBeInTheDocument()
    // BulkBar uses an explicit-verb label that pluralizes by count.
    expect(screen.getByRole('button', { name: /Send 1 reminder/ })).toBeInTheDocument()
  })

  it('bulk-marks the selected visits completed in one pass', async () => {
    bulkStatusMock.mockClear()
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [
        makeRow({ id: 'a1', patientId: 'p1', patientName: 'Mia Hayes' }),
        makeRow({ id: 'a2', patientId: 'p2', patientName: 'Liam Ross', startTime: new Date('2026-05-21T10:00:00Z') }),
      ],
      totals: { booked: 2, confirmed: 0, unconfirmed: 2 },
    }
    render(<AgendaView timeZone="America/Chicago" groups={[group]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getByLabelText('Select Mia Hayes'))
    fireEvent.click(screen.getByLabelText('Select Liam Ross'))
    fireEvent.click(screen.getByRole('button', { name: 'Mark completed' }))
    await waitFor(() => expect(bulkStatusMock).toHaveBeenCalledWith(['a1', 'a2'], 'completed'))
  })

  it('bulk "Add follow-up" creates one per selected patient', async () => {
    bulkFollowupMock.mockClear().mockResolvedValue({ ok: true, created: 2 })
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [
        makeRow({ id: 'a1', patientId: 'p1', patientName: 'Mia Hayes' }),
        makeRow({ id: 'a2', patientId: 'p2', patientName: 'Liam Ross', startTime: new Date('2026-05-21T10:00:00Z') }),
      ],
      totals: { booked: 2, confirmed: 0, unconfirmed: 2 },
    }
    render(<AgendaView timeZone="America/Chicago" groups={[group]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getByLabelText('Select Mia Hayes'))
    fireEvent.click(screen.getByLabelText('Select Liam Ross'))
    fireEvent.click(screen.getByRole('button', { name: 'Add follow-up' }))

    expect(screen.getByText(/Follow-up for 2 patients/)).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Call about rebooking/), { target: { value: 'Rebook them' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }))

    await waitFor(() =>
      expect(bulkFollowupMock).toHaveBeenCalledWith(['p1', 'p2'], {
        title: 'Rebook them',
        dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    )
  })

  it('dedups a patient picked via two of their visits', async () => {
    bulkFollowupMock.mockClear().mockResolvedValue({ ok: true, created: 1 })
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [
        makeRow({ id: 'a1', patientId: 'p1', patientName: 'Mia Hayes' }),
        makeRow({ id: 'a2', patientId: 'p1', patientName: 'Mia Again', startTime: new Date('2026-05-21T10:00:00Z') }),
      ],
      totals: { booked: 2, confirmed: 0, unconfirmed: 2 },
    }
    render(<AgendaView timeZone="America/Chicago" groups={[group]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getByLabelText('Select Mia Hayes'))
    fireEvent.click(screen.getByLabelText('Select Mia Again'))
    fireEvent.click(screen.getByRole('button', { name: 'Add follow-up' }))

    // Two visits, one patient → the composer counts a single patient.
    expect(screen.getByText(/Follow-up for 1 patient(?!s)/)).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText(/Call about rebooking/), { target: { value: 'Ring Mia' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add$/ }))

    await waitFor(() =>
      expect(bulkFollowupMock).toHaveBeenCalledWith(['p1'], expect.objectContaining({ title: 'Ring Mia' })),
    )
  })

  it('renders saved views as reopen pills under /appointments', () => {
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [makeRow()],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    }
    render(
      <AgendaView timeZone="America/Chicago"
        groups={[group]}
        meta={baseMeta}
        filters={baseFilters}
        orgName="Acme"
        savedViews={[{ id: 'v1', name: 'No-shows', query: 'attention=no_show' }]}
      />,
    )
    const link = screen.getByRole('link', { name: 'No-shows' })
    expect(link.getAttribute('href')).toBe('/appointments?attention=no_show')
  })

  // ── Design System v2 vocabulary ─────────────────────────────────────
  // These pin the v2 instrument-panel skin so a regression to the legacy
  // flat-white-card look fails loudly (DESIGN-SYSTEM.md Parts 2/5).
  describe('v2 skin', () => {
    const group = (): AppointmentDayGroup => ({
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [makeRow({ patientName: 'Mia Hayes', startTime: new Date('2026-05-21T09:00:00Z') })],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    })

    it('renders agenda rows as etched v2-cards (no flat white card)', () => {
      const { container } = render(
        <AgendaView timeZone="America/Chicago" groups={[group()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />,
      )
      const card = container.querySelector('li.v2-card')
      expect(card).not.toBeNull()
      // The legacy flat-white data surface must be gone (secondary buttons,
      // e.g. the EncodingLegend "Key", legitimately keep a white skin — so we
      // scope the negative check to the agenda row containers).
      expect(container.querySelector('li.bg-white')).toBeNull()
    })

    it('renders the time column in Geist Mono (font-mono-num)', () => {
      render(<AgendaView timeZone="America/Chicago" groups={[group()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
      // 09:00 UTC formats to a wall-clock time in the test env; assert the
      // numeral cell carries the mono utility.
      const timeCell = document.querySelector('.font-mono-num')
      expect(timeCell).not.toBeNull()
    })

    it('puts a teal selection ring on a checked row (selection ≠ status)', () => {
      const { container } = render(
        <AgendaView timeZone="America/Chicago" groups={[group()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />,
      )
      expect(container.querySelector('li.ring-teal-500\\/40')).toBeNull()
      fireEvent.click(screen.getByLabelText('Select Mia Hayes'))
      expect(container.querySelector('li.ring-teal-500\\/40')).not.toBeNull()
    })

    it('renders the filter bar as a v2-panel', () => {
      const { container } = render(
        <AgendaView timeZone="America/Chicago" groups={[group()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />,
      )
      expect(container.querySelector('.v2-panel')).not.toBeNull()
    })
  })
})

/**
 * docs/ACTIVATION.md law 3 — with no practice software bound, today's agenda
 * holds only website + staff bookings, so an empty "today" is not a quiet
 * morning: the state names its source and opens the S4 door. Once a PMS
 * feeds the day, the quiet-morning copy is earned. Same copy home as the
 * Overview (lib/pms-link.ts), so the two pages cannot disagree.
 */
describe('AgendaView — the empty "today" tells the truth about its source', () => {
  const today = { ...baseFilters, window: 'today' as const }

  it('with no PMS, names the source and opens the connect door — never "quiet morning"', () => {
    render(<AgendaView timeZone="America/Chicago" groups={[]} meta={baseMeta} filters={today} orgName="Acme" pmsLink={{ kind: 'none' }} />)
    expect(screen.getByText('Only visits booked through your website show here.')).toBeInTheDocument()
    expect(screen.queryByText(/quiet morning/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Connect it/ })).toHaveAttribute('href', '/integrations/pms')
  })

  it('with a PMS, an empty today is a real quiet morning with the share-link door', () => {
    render(<AgendaView timeZone="America/Chicago" groups={[]} meta={baseMeta} filters={today} orgName="Acme" pmsLink={{ kind: 'connected' }} />)
    expect(screen.getByText('Nothing booked today.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Share your booking link/ })).toHaveAttribute('href', '/website/share')
  })
})

/**
 * MARK DONE → BOOK THE NEXT ONE. The row-level "Mark done" toast carries a
 * "Book next visit" action when the completed visit's patient has nothing on
 * the books after it; the action opens the New-booking drawer already on
 * that patient, seeded on their recall day and the visit's type. A result
 * that does not KNOW (no flag, or true) keeps the plain toast.
 */
describe('AgendaView — the Marked-done toast books the next visit', () => {
  const pastOpen = (): AppointmentDayGroup => ({
    date: new Date('2026-05-21T00:00:00Z'),
    label: 'Wed May 21',
    rows: [makeRow({ id: 'a1', patientId: 'p1', status: 'scheduled', type: 'cleaning', startTime: new Date('2026-05-21T09:00:00Z') })],
    totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
  })

  it('offers "Book next visit" and opens the booking drawer on the patient, seeded', async () => {
    markCompletedMock.mockResolvedValueOnce({
      ok: true, reviewSent: false, patientId: 'p1', visitType: 'cleaning', nextVisitBooked: false, nextVisitDateKey: '2026-11-21',
    } as never)
    render(<AgendaView timeZone="America/Chicago" groups={[pastOpen()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getByRole('button', { name: /Mark done/ }))
    const door = await screen.findByRole('button', { name: 'Book next visit' })
    expect(screen.getByRole('status')).toHaveTextContent(/Nothing is booked after it yet/)
    fireEvent.click(door)
    expect(screen.getByTestId('new-booking-drawer').textContent).toContain('seed:p1:2026-11-21:cleaning')
    // The toast dismissed with the click.
    expect(screen.queryByRole('status')).toBeNull()
    // Closing the drawer clears the seed, so "+ New booking" is a clean slate again.
    fireEvent.click(screen.getByText('close-drawer'))
    fireEvent.click(screen.getAllByText('+ New booking')[0])
    expect(screen.getByTestId('new-booking-drawer').textContent).toContain('seed:-:-:-')
  })

  it('keeps the plain toast when the next visit is booked, or when the result does not say', async () => {
    markCompletedMock.mockResolvedValueOnce({
      ok: true, reviewSent: true, patientId: 'p1', visitType: 'cleaning', nextVisitBooked: true, nextVisitDateKey: null,
    } as never)
    const { unmount } = render(<AgendaView timeZone="America/Chicago" groups={[pastOpen()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getByRole('button', { name: /Mark done/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('Marked done — review request sent.')
    expect(screen.queryByRole('button', { name: 'Book next visit' })).toBeNull()
    unmount()

    markCompletedMock.mockResolvedValueOnce({ ok: true, reviewSent: false } as never)
    render(<AgendaView timeZone="America/Chicago" groups={[pastOpen()]} meta={baseMeta} filters={baseFilters} orgName="Acme" />)
    fireEvent.click(screen.getByRole('button', { name: /Mark done/ }))
    expect(await screen.findByRole('status')).toHaveTextContent('Marked done.')
    expect(screen.queryByRole('button', { name: 'Book next visit' })).toBeNull()
  })
})

describe('the agenda row’s medical-alert pill (ML-27)', () => {
  it('renders "⚠ first alert +N" in the warn tone with the full list on the title, and leads the glyph cluster', () => {
    const group: AppointmentDayGroup = {
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Wed May 21',
      rows: [
        makeRow({ id: 'a1', patientName: 'Mia Hayes', intakeAlerts: { submissionId: 'sub_1', alerts: ['Allergic to penicillin', 'Takes warfarin (blood thinner)'] } }),
        makeRow({ id: 'a2', patientName: 'Liam Brooks', intakeAlerts: null }),
      ],
      totals: { booked: 2, confirmed: 0, unconfirmed: 2 },
    }
    render(<AgendaView timeZone="America/Chicago" groups={[group]} meta={baseMeta} filters={baseFilters} orgName="Acme Dental" />)
    const pill = screen.getByTitle('From their intake form: Allergic to penicillin · Takes warfarin (blood thinner)')
    expect(pill).toHaveAttribute('data-tone', 'warn')
    expect(pill).toHaveTextContent('Allergic to penicillin')
    expect(pill).toHaveTextContent('+1')
    // One row carries the registry glyph; the other carries nothing.
    expect(screen.getAllByLabelText('Medical alert on the intake form')).toHaveLength(1)
    expect(screen.getAllByTitle(/From their intake form/)).toHaveLength(1)
  })
})

describe('the agenda row’s time is the CLINIC’s wall clock', () => {
  // Found driving the product, 2027-01-01. The row formatted its time on the
  // viewer's own clock — which on the server is UTC — while the day headers
  // were grouped on the clinic's. A midnight-Central visit was server-rendered
  // "6:00 AM" and repainted "12:00 AM" in the browser: a hydration error on
  // every load of the schedule. The time now takes the clinic's zone, so the
  // string is the same wherever it is rendered.
  it('renders a 15:00Z visit as 10:00 AM Central and 8:00 AM Pacific, whatever clock the process runs on', () => {
    const group = (): AppointmentDayGroup => ({
      date: new Date('2026-05-21T00:00:00Z'),
      label: 'Thu May 21',
      rows: [makeRow({ id: 'tz1', patientName: 'Mia Hayes', startTime: new Date('2026-05-21T15:00:00Z') })],
      totals: { booked: 1, confirmed: 0, unconfirmed: 1 },
    })
    const central = render(<AgendaView timeZone="America/Chicago" groups={[group()]} meta={baseMeta} filters={baseFilters} orgName="Acme Dental" />)
    expect(screen.getByText('10:00 AM')).toBeInTheDocument()
    central.unmount()
    render(<AgendaView timeZone="America/Los_Angeles" groups={[group()]} meta={baseMeta} filters={baseFilters} orgName="Acme Dental" />)
    expect(screen.getByText('8:00 AM')).toBeInTheDocument()
  })
})
