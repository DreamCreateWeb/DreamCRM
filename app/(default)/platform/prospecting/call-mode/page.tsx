export const metadata = {
  title: 'Call Mode — DreamCRM',
  description: 'One call at a time — script on screen, keyboard outcomes, rehearsal booth.',
}

export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { requireTenant } from '@/lib/auth/context'
import { getCallQueue } from '@/lib/services/prospecting'
import { getCallReadiness } from '@/lib/services/prospect-readiness'
import { PROSPECTING_SETTINGS_HREF, readinessStory } from '@/lib/prospect-readiness'
import { PageFrame } from '@/components/ui/page-frame'
import { ActionButton } from '@/components/ui/action-button'
import { EmptyState } from '@/components/ui/empty-state'
import CallSession from './call-session'

/**
 * Call Mode — the cockpit for the part of the job the owner dreads. One
 * prospect at a time: the AI script for the first ten seconds, their local
 * time, the warm signals that prove it isn't really cold, and outcomes on
 * keys 1-5 that log + advance. The queue is pre-ordered warmest-first and
 * answerable-first (call windows) so momentum builds instead of draining.
 */
export default async function CallModePage() {
  const ctx = await requireTenant()
  if (ctx.tenantType !== 'platform' || !ctx.platformAdmin) redirect('/')

  const queue = await getCallQueue()
  // An empty queue is explained, never just announced: where the engine's
  // practices actually are, and the one lever that moves them.
  const story = queue.length === 0 ? readinessStory(await getCallReadiness()) : null

  return (
    <PageFrame width="6xl"
        eyebrow="Platform · Sales Pipeline"
        title="📞 Call Mode"
        subtitle="One call at a time. The script's on screen, the outcome is one key, and the next call loads itself."
        actions={
          <ActionButton href="/platform/prospecting" variant="secondary">
            ✕ End session
          </ActionButton>
        }
    >

      {queue.length === 0 ? (
        <EmptyState
          icon="📞"
          title="Nobody to call right now"
          body={
            story && story.counts.length > 0
              ? `Where the engine’s practices are right now: ${story.counts.join(' · ')}.${story.because ? ` ${story.because}` : ''}`
              : 'The queue fills from hand-raisers (they replied), follow-ups you promised, and every practice the engine has verified. There are no practices in the engine yet — discovery starts it.'
          }
          action={
            story?.settings ? (
              <ActionButton href={PROSPECTING_SETTINGS_HREF} variant="primary">
                Open prospecting settings
              </ActionButton>
            ) : (
              <ActionButton href="/platform/prospecting" variant="secondary">
                Back to the pipeline
              </ActionButton>
            )
          }
        />
      ) : (
        <CallSession items={queue} />
      )}
    </PageFrame>
  )
}
