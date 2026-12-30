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
- **Secret rotation** — his standing action item (`CLAUDE.md`, open item 1).
  Not the cycle's to touch; listed so the Sunday summary keeps it in view.

## Carry-over

*Work in flight: the branch, the PR, what is left. Empty means nothing is.*

- (nothing in flight)

## The queue

*Ranked. About fifteen lines. Every entry says where it came from. The seed
entries below were written on 2026-12-30 from a read of the docs, NOT of the
code — verify each against today's tree before building it.*

1. **Public clinic-site actions that trust a client-posted `orgId`** —
   `docs/RELEASE.md` Part 5, two entries still marked Open (the insurance-card
   scanner, found 2026-09-10; "three OTHER public clinic-site actions", found
   2026-09-14). Tenant scoping. Verify which are still real, fix with tests
   watched to fail, close the entries. (Tuesday's lane, or sooner.)
2. **Reconcile the stale "Open" entries in the defect ledger** — several
   predate fixes that never closed them. One defect, one entry, one verdict.
3. **`docs/POST-1.0.md` truth pass** — at least two ideas there read as
   unbuilt but shipped later (the failed-notification re-drive is a cron now;
   the metrics snapshot landed with migration 0188). Strike what shipped, so
   the feature backlog is real.
4. **The `no-bare-await` allowlist** — 122 sites left (`ALLOWLIST_CEILING`).
   Wrap them in `runAction` a file or two at a time. (Thursday's lane.)
5. **The page-frame adoption allowlist** — 25 pages still hand-roll their
   frame. (Thursday's lane.)
6. **A PMS write-op can become undrainable and invisible** — `docs/RELEASE.md`
   Part 5, Open since 2026-09-22, ranked "not 1.0" then. Re-read; build the
   visibility half if it is still true.
7. **Prospecting: six practices sat "waiting on their Google check" for ten
   days** (seen 2026-12-21). Find out whether Google keeps failing on them
   (the retry hold) or they were newly enriched; make the page say which.
8. **Intake: appointment-type and annual-refresh auto-send rules** —
   `docs/POST-1.0.md`. The audience rules shipped; these two did not.
9. **The refer-a-friend door on Growth** — `docs/STRUCTURE-AUDIT.md` change
   list, item 2, the one recommendation never built.
10. **Content-plan cards: per-piece photo slots** — `docs/POST-1.0.md`.
11. **An address field type for intake forms** — `docs/POST-1.0.md` (cut
    from v2).
12. **Module-deepening** — `docs/COMPETITIVE-GAPS.md`'s per-module lists,
    starting with whichever module Friday's drive found weakest.

## Friday's drive — whose turn

Appointments → Patients → Messages → Follow-ups & Leads → Intake Forms →
Insurance → Growth → Website → Payments & Shop → Settings → the patient
portal → the public clinic site → the platform's prospecting pages and the
cold-caller portal. **Next: Appointments.**

## Standing conditions (not incidents)

- `Post-merge review sweep` on `main` has been red since 2026-09-30: 43 merged
  pull requests carry `needs-sentinel-review` with no recorded review. It
  gates nothing. The cycle does not add to it — Phase 6 step 3 writes a
  verdict on every gated PR it opens.

---

## Nights

### 2026-12-30 — set up (not a night's run)

The cycle was created today at the owner's request: this log, the manual
(`docs/DAILY-CYCLE.md`) and the scheduled task. Nothing has run yet. The
first night starts from the queue above.
