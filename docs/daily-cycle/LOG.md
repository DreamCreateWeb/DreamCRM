# The nightly cycle — log, queue, and what is waiting

The memory of `docs/DAILY-CYCLE.md`. Each night reads the top of this file
first and writes to it last (inside that night's pull request). Newest night
first. Keep it short: this file is read every single night.

## Owner asks

*Dustin, or any session he is in, adds a line here. These outrank the backlog.
The night that finishes one moves it into its entry below.*

- (none yet)

## Waiting on the owner

*One line each, as a yes/no question where it can be one. Repeat it in the
note until he answers; remove it when he does.*

- **Prospecting — the Callers page box.** After #826 (resting practices reach
  a cold caller) the box counts every practice. If it shows a large number
  "checked and scored under your quality bar of 70", the Arkansas practices
  are there and under the bar — whether to lower the bar is his call (owner
  ruling P-04 set it). Needs a screenshot of the box from him; the counts-only
  read-check `prospect-pipeline-shape` exists but cannot be dispatched from a
  session (GitHub refuses the dispatch).
- **Merge #829?** It carries TWO nights (2027-01-01 and 2027-01-02: the
  appointment drawer fixes) and is green. The session's own permission check
  refuses the merge call, both nights, and the cycle does not work around a
  refusal — so every night ends as an open PR until the scheduled session is
  allowed to merge. **Let the night shift merge its own green work?** Until
  that is a yes, each night stacks on the last open PR so there is only ever
  one to merge. #828 is inside #829; close it once #829 is in.
- **Secret rotation** — his standing action item (`CLAUDE.md`, open item 1).
  Not the cycle's to touch; listed so the Sunday summary keeps it in view.

## Carry-over

*Work in flight: the branch, the PR, what is left. Empty means nothing is.*

- **#829** (`nightly/2027-01-02`, which contains #828's commits) — finished
  and green, NOT merged (see "Waiting on the owner"). The next night: if it is
  merged, confirm it serves, and clear this line; if it is still open, cut
  the new branch FROM `origin/nightly/2027-01-02` (after merging fresh `main`
  into it if `main` moved) so the owner still has one PR to merge, and say in
  the new PR's first line that it carries the earlier nights. At THREE nights
  stacked, stop building and spend the night on the docs/ledger lanes only —
  a PR nobody has merged should not keep growing.

## The queue

*Ranked. About fifteen lines. Every entry says where it came from. The seed
entries below were written on 2026-12-30 from a read of the docs, NOT of the
code — verify each against today's tree before building it.*

1. **Reconcile the stale "Open" entries in the defect ledger** — several
   predate fixes that never closed them. One defect, one entry, one verdict.
   Two are already verified (2027-01-01): the insurance-card scanner and the
   "three OTHER public clinic-site actions" entries both read "Open —" in
   their headings and FIXED in their bodies (DREAMCRM-32, #606); the three
   client-posted org ids that remain are allowlisted with reasons in
   `tests/guards/public-action-tenancy.test.ts` and are not defects. Retitle,
   do not rebuild. (Tuesday's lane.)
2. **The live demo clinic's schedule is seeded once and never rolled
   forward** — found 2027-01-01 reading the seeder: a resync only TOPS UP an
   existing demo, so its "upcoming" visits age into the past and that night's
   office-hours fix reaches only a freshly seeded demo. Read how production's
   demo keeps a future schedule (or does not), then make the resync re-anchor
   the seeded visits by persona. Also: seeded visits can land on a Saturday or
   Sunday the demo clinic is closed.
3. **The two BOOKING drawers still read the viewer's clock** — found
   2027-01-02 finishing the appointment drawer. `new-booking-drawer.tsx` and
   `book-from-patient-drawer.tsx` seed their day with `localDateKey` and turn
   a custom time into an instant with the browser's zone. The second is
   opened from four places (patient record, lead drawer, messages, the
   appointment drawer) and none passes a timezone: thread it through, use
   `clinicWallTimeInstant` / `clinicDayKey`, then delete `localDateKey`.
4. **Appointments says "N bookings in view" twice** (subtitle and pulse
   line; noted 2027-01-01). One of them should say something the other does
   not — e.g. how many still need confirming.
5. **`docs/POST-1.0.md` truth pass** — at least two ideas there read as
   unbuilt but shipped later (the failed-notification re-drive is a cron now;
   the metrics snapshot landed with migration 0188). Strike what shipped, so
   the feature backlog is real.
6. **The `no-bare-await` allowlist** — 122 sites left (`ALLOWLIST_CEILING`).
   Wrap them in `runAction` a file or two at a time. (Thursday's lane.)
7. **The page-frame adoption allowlist** — 25 pages still hand-roll their
   frame. (Thursday's lane.)
8. **A PMS write-op can become undrainable and invisible** — `docs/RELEASE.md`
   Part 5, Open since 2026-09-22, ranked "not 1.0" then. Re-read; build the
   visibility half if it is still true.
9. **Prospecting: six practices sat "waiting on their Google check" for ten
   days** (seen 2026-12-21). Find out whether Google keeps failing on them
   (the retry hold) or they were newly enriched; make the page say which.
10. **Intake: appointment-type and annual-refresh auto-send rules** —
   `docs/POST-1.0.md`. The audience rules shipped; these two did not.
11. **The refer-a-friend door on Growth** — `docs/STRUCTURE-AUDIT.md` change
   list, item 2, the one recommendation never built.
12. **Content-plan cards: per-piece photo slots** — `docs/POST-1.0.md`.
13. **An address field type for intake forms** — `docs/POST-1.0.md` (cut
    from v2).
14. **Module-deepening** — `docs/COMPETITIVE-GAPS.md`'s per-module lists,
    starting with whichever module Friday's drive found weakest.

## Friday's drive — whose turn

Appointments → Patients → Messages → Follow-ups & Leads → Intake Forms →
Insurance → Growth → Website → Payments & Shop → Settings → the patient
portal → the public clinic site → the platform's prospecting pages and the
cold-caller portal. **Next: Patients.**

## Standing conditions (not incidents)

- `Post-merge review sweep` on `main` has been red since 2026-09-30: 43 merged
  pull requests carry `needs-sentinel-review` with no recorded review. It
  gates nothing. The cycle does not add to it — Phase 6 step 3 writes a
  verdict on every gated PR it opens.

---

## Nights

### 2027-01-02 (Sat) — tests & reliability

- **Morning-after:** production healthy (`/api/health` 200, build `myaji9is`,
  the three pinned pages 200). `main` has not moved since `9133f59`; every
  workflow on it green except the standing review sweep. #828 still open and
  green — the merge call was refused again, so tonight is stacked on it.
- **Saturday's lane:**
  - The week's flake read: 0 red and 0 re-runs across CI, Nightly, Post-merge
    E2E and the weekly flake digest since 12-26. Nothing to chase.
  - **A journey that really moves a visit from the staff drawer** (queue
    item 4) — `e2e/staff-day.spec.ts`, its own seeded filling, the minted
    copy swept on restore. 52 of 52 locally with `--retries=0`.
- **Build slot — the drawer on the clinic's clock** (queue item 3): the
  visit time, the reschedule panel's day / custom time, the in-office check,
  the intake date and the fast-pass date. New pure helpers
  `clinicWallTimeInstant` + `clinicTimeValue`. The panel's test now runs
  against a Honolulu clinic and was watched to fail on the old drawer.
- **Found writing the journey:** a move closed the drawer and said nothing.
  It now says "Moved to <day> at <time>."
- **Ship:** #829 opened (carries #828). Not merged — same refusal.
- **For next time:** the e2e harness needs `PATH` to include
  `/usr/lib/postgresql/16/bin` and `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium`;
  a fresh build + one spec is about 6 minutes here.

### 2027-01-01 (Fri) — the first night

- **Morning-after:** production healthy (`/api/health` 200, build `myaji9is`);
  the last deploy, its migration check, Post-merge E2E, the GitHub Nightly and
  the error scans all green on `9133f59`. None of the cycle's PRs open.
- **Friday's drive — Appointments**, demo clinic on the throwaway Postgres,
  390 and 1440. Found and fixed, each with a test watched to fail:
  1. **Reschedule could not be confirmed from the staff drawer** — the panel
     opened under the drawer's sticky header and action row (and across the
     whole page on desktop). Ledger entry in `docs/RELEASE.md` Part 5.
  2. **A hydration error on every load of the schedule** — row times were the
     viewer's clock (UTC on the server). They are the clinic's clock now.
  3. At 390 the row's status cluster crushed the patient's name to "Marc…";
     it takes its own line on a phone. The fast-pass bar no longer wraps a
     word at a time.
- **Build slot:** `snapToOfficeHours` — a freshly seeded demo no longer books
  a cleaning at midnight (the seed is "now ± offset" and ran at 2 AM). Small
  on purpose; what it exposed is queue item 2.
- **Not changed, noted:** the page says "N bookings in view" twice (subtitle
  and pulse line) — one of them should say something else.
- **Ship:** #828 opened, required checks green on `e1c210c7`; the merge call
  was refused by the session's permission check, so it waits for the owner.
- **How to stand the drive up** (for next Friday): initdb a cluster on a spare
  port, `node scripts/migrate.mjs`, `node scripts/e2e-seed.mjs`, `pnpm build`,
  `pnpm start`, `node scripts/resync-demo.mjs` (needs `CRON_SECRET` + `PORT`),
  then insert a `user` + owner `member` + `session` row for the demo org and
  sign the cookie the way `e2e/staff-day.spec.ts` does. Local Playwright needs
  `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium`. Set the browser context's
  `timezoneId` to a US zone — the default (UTC) hides every clock bug.

### 2026-12-30 — set up (not a night's run)

The cycle was created today at the owner's request: this log, the manual
(`docs/DAILY-CYCLE.md`) and the scheduled task. Nothing has run yet. The
first night starts from the queue above.
