import { test, expect } from '@playwright/test'
import { restoresSeedScope } from './reseed'
import { expectNoA11yViolations } from './axe'
import { createHmac } from 'node:crypto'

/**
 * The staff day — confirm / complete / cancel from the appointments drawer
 * (docs/E2E.md item 3). This is the desk's side of the same machinery the
 * portal specs drive from the patient's side: the agenda list, the drawer,
 * the confirm dialog, and the optimistic status flips, all in a real browser.
 *
 * Signs in as Dana Frontdesk (owner of the live clinic, seeded session).
 * One patient, three visits, one per action — confirm and cancel are
 * terminal-adjacent, so a single row cannot be walked through all three. The
 * rows all name the same patient; the visit TYPE tells them apart, which is
 * also how each row's open button is named ("cleaning — open Riley
 * Staffday's visit").
 */

const SESSION_TOKEN = 'e2e-staff-session-token'
const BASE = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3100'

function signedSessionCookie(): string {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error('BETTER_AUTH_SECRET not set — run through scripts/e2e-harness.sh')
  const sig = createHmac('sha256', secret).update(SESSION_TOKEN).digest('base64')
  return encodeURIComponent(`${SESSION_TOKEN}.${sig}`)
}

// This spec CONSUMES its seeded rows, so restore them before every attempt
// (DREAMCRM-19). Without this a Playwright retry starts with the fixture
// already spent and dies on its first assertion, burying the real failure.
// 'staff-day' is the scope THIS file owns — see scripts/e2e-seed.mjs.
restoresSeedScope('staff-day')

test.describe('the staff day (appointments drawer)', () => {
  test.beforeEach(async ({ context }) => {
    await context.addCookies([
      { name: 'better-auth.session_token', value: signedSessionCookie(), url: BASE },
    ])
  })

  /**
   * An agenda row — a real `listitem` again, so that is what we locate.
   *
   * It used to be an `li[role="button"]`, which is why this used to read
   * `getByRole('button', …)`. That shape put the row's checkbox, patient link
   * and inline actions inside a button (`nested-interactive`) and left the
   * surrounding list with no list items in it (`list`); the row is now a plain
   * clickable list item whose keyboard door is a button on the visit type.
   */
  function row(page: import('@playwright/test').Page, type: string) {
    return page
      .getByRole('listitem')
      .filter({ hasText: 'Riley Staffday' })
      .filter({ hasText: type })
      .first()
  }

  /** Open a row's drawer through its own button, not by clicking the row's
   *  centre — the intent is "activate the row", and the button is where a
   *  keyboard user activates it too. */
  function openRow(page: import('@playwright/test').Page, type: string) {
    return row(page, type)
      .getByRole('button', { name: /open Riley Staffday's visit/i })
      .click()
  }

  const drawer = (page: import('@playwright/test').Page) =>
    page.getByRole('dialog', { name: 'Appointment', exact: true })

  /**
   * THE RESCHEDULE PANEL'S OWN BUTTONS ARE REACHABLE (found driving the product,
   * 2027-01-01). The panel opened UNDER the drawer's sticky header and footer:
   * "← Back" sat beneath the close button and "Confirm reschedule" beneath the
   * drawer's action row, so a visit could not be moved from the drawer at all —
   * and on a wide screen the panel spread across the whole page. Nothing here
   * is spent: `trial` runs Playwright's full "would this click land on THIS
   * element" check without clicking, which is exactly the property that broke.
   */
  test('the reschedule panel sits over the drawer, and its buttons can be pressed', async ({ page }) => {
    await page.goto('/appointments')
    await expect(row(page, 'checkup')).toBeVisible({ timeout: 30_000 })
    await openRow(page, 'checkup')
    await drawer(page).getByRole('button', { name: 'Reschedule', exact: true }).click()

    const panel = page.getByRole('dialog', { name: 'Reschedule appointment' })
    await expect(panel).toBeVisible()
    await panel.getByRole('button', { name: 'Confirm reschedule' }).click({ trial: true, timeout: 5_000 })

    // The panel is the drawer's width, not the page's.
    const drawerBox = await page.getByRole('dialog', { name: 'Appointment', exact: true }).boundingBox()
    const panelBox = await panel.boundingBox()
    expect(panelBox?.width).toBe(drawerBox?.width)
    expect(panelBox?.x).toBe(drawerBox?.x)

    // And the way back works: the drawer's own actions return.
    await panel.getByRole('button', { name: '← Back' }).click({ timeout: 5_000 })
    await expect(panel).toBeHidden()
    await expect(drawer(page).getByRole('button', { name: 'Mark confirmed' })).toBeVisible()
  })

  test('confirm a visit from the drawer', async ({ page }) => {
    await page.goto('/appointments')
    const visit = row(page, 'checkup')
    await expect(visit).toBeVisible({ timeout: 30_000 })

    await expectNoA11yViolations(page, 'staff: the day agenda')

    await openRow(page, 'checkup')
    await expect(drawer(page)).toBeVisible()

    // A drawer is the classic runtime-only a11y surface: it is a portal, so
    // its markup never sits next to the page's in the source, and everything
    // that matters about it (its accessible name, whether the rest of the
    // page is still reachable behind it) only exists once it is open.
    await expectNoA11yViolations(page, 'staff: appointment drawer open')

    await drawer(page).getByRole('button', { name: 'Mark confirmed' }).click()
    await expect(page.getByRole('status')).toContainText('Confirmed.', { timeout: 30_000 })

    // Durable, past the optimistic flip.
    await page.reload()
    await expect(row(page, 'checkup')).toBeVisible({ timeout: 30_000 })
    await expect(row(page, 'checkup').getByText('Confirmed', { exact: true })).toBeVisible()
  })

  test('complete a past visit from the drawer', async ({ page }) => {
    // "Mark completed" only appears once the visit is in the past, and the
    // Past 30 days chip ends at the CLINIC-LOCAL day start — so the seeded
    // cleaning sits two UTC days back (scripts/e2e-seed.mjs explains why one
    // was not enough).
    await page.goto('/appointments?window=past_30d')
    await expect(row(page, 'cleaning')).toBeVisible({ timeout: 30_000 })
    await openRow(page, 'cleaning')

    await drawer(page).getByRole('button', { name: 'Mark completed' }).click()
    await expect(page.getByRole('status')).toContainText('Marked completed.', { timeout: 30_000 })

    await page.goto('/appointments?window=past_30d')
    await expect(row(page, 'cleaning')).toBeVisible({ timeout: 30_000 })
    await expect(row(page, 'cleaning').getByText('Completed', { exact: true })).toBeVisible()
  })

  test('cancel a visit from the drawer, through the confirm dialog', async ({ page }) => {
    await page.goto('/appointments')
    await expect(row(page, 'consultation')).toBeVisible({ timeout: 30_000 })
    await openRow(page, 'consultation')

    await drawer(page).getByRole('button', { name: 'Cancel appointment' }).click()
    // The dialog's confirm button shares its accessible name with the drawer
    // button that opened it — scope to the dialog.
    const confirm = page.getByRole('dialog', { name: 'Cancel this appointment?' })
    // The dialog says what WILL happen (2026-10-26, `cancelNoticeFor`): Riley
    // has an email on file and the cancellation email is on by default, so
    // the honest line is the email one — never the old "will not be notified"
    // that was false for every clinic with the automation on.
    await expect(confirm.getByText(/We’ll email Riley that it’s cancelled/)).toBeVisible()

    // Two stacked dialogs — the drawer plus the confirm on top of it. Nothing
    // read from source can tell you what a screen reader finds here.
    await expectNoA11yViolations(page, 'staff: cancel-appointment confirmation over the drawer')

    await confirm.getByRole('button', { name: 'Cancel appointment' }).click()

    await expect(page.getByRole('status')).toContainText('Cancelled.', { timeout: 30_000 })

    await page.reload()
    await expect(row(page, 'consultation')).toBeVisible({ timeout: 30_000 })
    await expect(row(page, 'consultation').getByText('Cancelled', { exact: true })).toBeVisible()
  })
})
