export const metadata = {
  title: 'Appointments - DreamCRM',
  description: 'Confirm, reschedule, and follow up on your upcoming visits',
}

export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getFeatureSwitchState } from '@/lib/services/feature-switches'
import { requireTenant } from '@/lib/auth/context'
import {
  listAppointments,
  getAppointmentFilterMeta,
  groupByDay,
  type AppointmentListFilters,
} from '@/lib/services/appointments'
import { listSavedViews } from '@/lib/services/saved-views'
import { getClinicTimeZone } from '@/lib/services/clinic-timezone'
import { listWaitlist } from '@/lib/services/appointment-waitlist'
import { getPmsLink } from '@/lib/services/pms-link'
import {
  normalizeAppointmentViewFilters,
  appointmentViewFiltersToQuery,
  APPT_ATTENTION_KEYS,
} from '@/lib/types/appointment-views'
import AgendaView from './agenda-view'
import WaitlistPanel from './waitlist-panel'
import ModuleHint from '@/components/onboarding/module-hint'

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function parseWindow(raw: string | string[] | undefined): AppointmentListFilters['window'] {
  const v = typeof raw === 'string' ? raw : ''
  const valid = ['today', 'tomorrow', 'this_week', 'next_14d', 'all_upcoming', 'past_30d'] as const
  return (valid as readonly string[]).includes(v) ? (v as AppointmentListFilters['window']) : 'next_14d'
}

// Exported for the executed URL-seam test (round-4 audit: a local copy of the
// valid list silently dropped 'unmarked', killing the catch-net's CTA + chip —
// the vocabulary now has ONE home in lib/types/appointment-views.ts).
export function parseAttention(raw: string | string[] | undefined): NonNullable<AppointmentListFilters['attention']> {
  const v = typeof raw === 'string' ? raw : ''
  if (!v) return []
  const parts = v.split(',').filter(Boolean)
  return parts.filter((p) => (APPT_ATTENTION_KEYS as readonly string[]).includes(p)) as NonNullable<
    AppointmentListFilters['attention']
  >
}

export default async function AppointmentsPage({ searchParams }: PageProps) {
  const ctx = await requireTenant()
  if (ctx.tenantType === 'patient') redirect('/patient/dashboard')
  if (ctx.tenantType === 'caller') redirect('/calls')
  if (ctx.tenantType === 'platform') redirect('/calendar')

  const params = await searchParams
  const filters: AppointmentListFilters = {
    window: parseWindow(params.window),
    attention: parseAttention(params.attention),
    providerId: typeof params.provider === 'string' ? params.provider : undefined,
    source: typeof params.source === 'string' ? params.source : undefined,
    search: typeof params.q === 'string' ? params.q : undefined,
  }

  const [rows, meta, viewRows, timeZone, waitlistRows, pmsLink] = await Promise.all([
    listAppointments(ctx.organizationId, filters),
    getAppointmentFilterMeta(ctx.organizationId),
    listSavedViews(ctx.organizationId, 'appointments'),
    getClinicTimeZone(ctx.organizationId),
    listWaitlist(ctx.organizationId),
    // The PMS link (never throws): an empty "today" with no bridge is not a
    // quiet morning — the agenda's empty state says so (law 3).
    getPmsLink(ctx.organizationId),
  ])
  const groups = groupByDay(rows, timeZone)
  // Map each stored view to the chip the bar needs (name + reopen query).
  const intakeOpen = await getFeatureSwitchState(ctx.organizationId).then((s) => s.intake_forms).catch(() => true)
  const savedViews = viewRows.map((v) => {
    const f = normalizeAppointmentViewFilters(v.filters)
    return { id: v.id, name: v.name, query: appointmentViewFiltersToQuery(f) }
  })
  // Serialize for the client panel (Dates → ISO strings).
  const waitlistEntries = waitlistRows.map((w) => ({
    id: w.id,
    patientId: w.patientId,
    patientName: w.patientName,
    visitTypeLabel: w.visitTypeLabel,
    providerName: w.providerName,
    currentVisitAtIso: w.currentVisitAt ? w.currentVisitAt.toISOString() : null,
    pendingOffers: w.pendingOffers,
  }))

    return (
    <>
      <div className="px-4 sm:px-6 lg:px-8 pt-6 w-full max-w-[96rem] mx-auto -mb-2">
        <ModuleHint id="appointments" />
        <WaitlistPanel entries={waitlistEntries} timeZone={timeZone} />
      </div>
    <AgendaView
      groups={groups}
      meta={meta}
      filters={filters}
      orgName={ctx.organizationName}
      savedViews={savedViews}
      intakeOpen={intakeOpen}
      pmsLink={pmsLink}
      timeZone={timeZone}
    />
    </>
  )
}
