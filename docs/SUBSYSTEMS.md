# DreamCRM — Subsystem reference (long form)

Moved out of `CLAUDE.md` on 2026-11-03 so the working manual stays lean
(every agent start was paying ~40k tokens for the narrative). Nothing here
was rewritten: these are the manual's long-form sections, verbatim, as they
stood that day. `CLAUDE.md` + the code are the source of truth for CURRENT
state; this file is the detail behind its pointers. Newer detail lands in
`docs/HISTORY.md` (the build log) — update THIS file only when a subsystem's
standing rules change.

---

## The marketing site's language (BRAND.md) — the page-by-page record

| [`BRAND.md`](./BRAND.md) | The MARKETING SITE's personality language ("Daylight Dream", owner-approved 2026-09-14 on DREAMCRM-43 and reversed from a night hero to light throughout on DREAMCRM-67, 2026-09-15) — mood, palette energy, shape, type, emoji/copy voice, motion + the cinematic scroll spine, the contrast law, scaling and imagery. NOTE: the FOLD, the scroll spine and the CHROME look like it — Part 8 move 1 landed on DREAMCRM-69 (the night band is deleted, not dormant), move 2 on DREAMCRM-70 (the cinematic pin-and-scroll section under the ticker), move 3 on DREAMCRM-71 (tone tiles replace `CheckIcon` everywhere) and move 4 on DREAMCRM-72 (the shared chrome — `MarketingHeader`, `MarketingFooter`, `PageHero` — so all eight subpages now OPEN in the language). Both owner vetoes are closed in code at every call site: `NIGHT_GRID`, `HERO_DOT_GRID` and `CheckIcon` are deleted rather than dormant, and `tests/marketing/no-drawn-grid.test.ts` + `tests/marketing/tone-tiles.test.ts` hold each at zero by asking the tree. Move 5 landed on DREAMCRM-73 (`scripts/decorative-layer-grade.mjs` — the renamed decorative-layer grader, re-anchored at the light hero, the ticker and the final CTA panel, extremum per sample rather than a global constant; measured run in Part 7). Move 6 is in progress, one page per PR: PRICING landed on DREAMCRM-75 (hard-left sections on one column, the price panel breaking the hero's seam, Part 3's radius ladder, the 26-row inventory's two-tier shape kept deliberately, and every price on the page resolved from `getQuotedPlan()` — the grader now takes a `path` per sample and grades subpages too). COMPARE landed on DREAMCRM-76 (both files; `compare/[vendor]` had never inherited move 4's `PageHero` and gained it, plus a two-price panel breaking the seam; `SectionOpener` promoted out of the pricing page into `components/marketing/ui.tsx`) — and it CLOSED the two Part 5 ledger entries on the capability matrix by reflowing it (card per capability below `md`, a real `<table>` with no `min-width` above), so `/compare/[vendor]` no longer drags 212px sideways at 390 and has no scroll region for `scrollable-region-focusable` to be about. The cause was NOT the "flex/grid item without `min-width: 0`" the ledger guessed: `MatrixMark`'s `sr-only` spans are `position: absolute` with no positioned ancestor inside the scroll box, so their containing block resolved to the ICB outside it and they widened the DOCUMENT from their static positions — scrollable overflow follows the containing-block chain, not DOM ancestry. Part 10's zero-horizontal-scroll rule is now a TEST rather than a habit: `e2e/marketing-viewport.spec.ts` grades every code-backed marketing page at 390/834/1440 on `documentElement.scrollWidth` (a new blocking-assertion class inside `e2e` — registered in `INTAKE_RULES`). PRODUCT landed on DREAMCRM-77 (the longest page on the site; the move was STRUCTURE rather than skin — it is a numbered tour now, with a chapter mark per section and a sticky CHAPTER RAIL carrying the header's own gradient underline on the chapter you are in, hard left on one column with the left/right alternation retired, the product column widened from six grid columns to seven). Two things from it generalise: a sticky structural rail column is a narrower CONTAINER by another name (the first draft moved every heading ~180px right of the hero's), and the page's translucent sticky nav went OPAQUE rather than gaining a second guarded alpha — `token-contrast.test.ts`'s sticky-fill arithmetic reads `chrome.tsx` by name and asserts exactly one alpha there, so a second glass bar anywhere else on the site is ungraded by construction. WHY landed on DREAMCRM-78 (the manifesto; the six beliefs stop being a card grid and become a numbered manifesto — claim left, argument right, `NN / 06` as a mono numeral, hard left on the hero's own column; nothing below the hero carries a decorative layer, which is Part 7's answer for a reading page; the two checkable honesty tenets carry a receipt link to the page that proves them and THE PRICE IS ON THE PAGE, resolved from `getQuotedPlan()` — the pricing-price-source scan now covers this route too, and all three tenets are pinned against a restyle that softens a body rather than a heading). RESOURCES landed on DREAMCRM-79 (four routes, not one — the hub plus three guides; the three ARTICLES had never inherited move 4 at all, they rendered a bespoke `from-teal-50/60` band, which is the SECOND time the count of pages wearing this brand was wrong in the same direction after `compare/[vendor]`. The hub's three equal cards became an INDEX whose rows say what is actually in each guide; the articles gained a CHAPTER RAIL derived from their own `GuideH2` children, on the RIGHT so the reading column still starts at the `h1` — page 3's rail lesson with the sign flipped; `ScriptCard` grew `kind="figures"` because the membership guide's leader-dot arithmetic had never lined up in a proportional face under `pre-line`, which also ate its indentation; and the shared shell's typed `$200/mo` now resolves from `getQuotedPlan()` — it was live on three public pages while counting as one surface. Two new axe stops at a ceiling of ZERO. No emoji: the ISSUE asked for them and was wrong — Part 5's body-copy clause is for plain unicode AND needs a named human, and these guides have no byline). Page 6 (grade, roi, partner-program, blog, changelog, docs) is all that is left. Two rules page 5 changed for everyone: GRADE ALL THREE WIDTHS — "834 is worst" held for five pages and is dead (both this page's worst runs are eyebrows at 390), and CHECK WHETHER A PAGE ACTUALLY RENDERS `PageHero` rather than trusting a count of subpages. Part 8 says which move closes each gap. The hand-graded contrast table still binds the FOOTER, which stays dark (no automated guard can see a dark band inside a light-mode page). Read before touching `app/(marketing)` or `components/marketing`. Scope: marketing only — the dashboard keeps DESIGN-SYSTEM.md. |

---

## Stack (long form)

## Stack

- **Next.js 16** (App Router, Turbopack), TypeScript, Tailwind 4, React 19
- **Drizzle ORM** on **AWS RDS Postgres** (`us-east-1`; node-postgres, private/VPC-only)
- **better-auth** with Organizations plugin (multi-tenant) + magic-link (patients)
- **Stripe** — platform billing (Checkout + Customer Portal + webhooks), **Stripe
  Connect** Standard for clinic shop/membership/balance payments, Connect
  **Express** for partner payouts
- **Email: Resend (LIVE)** from the verified `dreamcreatestudio.com` domain
  (`EMAIL_DRIVER=resend`). SES driver kept as inert fallback (prod access was
  denied twice). Per-clinic sender identity Tier 1 (platform domain, clinic name)
  + Tier 2 (clinic's connected Gmail) — see `lib/email-identity.ts` +
  `lib/services/clinic-sender.ts`; `deliver()` in `lib/email.ts` routes it.
  Inbound patient replies → /messages are LIVE (2026-07-23:
  `INBOUND_REPLY_DOMAIN=in.dreamcreatestudio.com`, Resend inbound domain +
  MX at name.com, webhook on www w/ all events incl. email.received +
  email.opened, open tracking on) — `lib/inbound-email.ts` pure helpers +
  `lib/services/inbound-reply.ts`; runbook `docs/inbound-email.md`. The
  SENDING domain receives too (apex MX, same day): fresh mail to
  `slug@dreamcreatestudio.com` rides the same clinic flow; non-slug locals
  (hello@, support@) forward to platform owners/admins. Email-auth posture:
  DMARC p=quarantine + apex SPF `-all` + registrar autorenew ON (see the
  runbook's posture section).
- **Storage: AWS S3** (`STORAGE_DRIVER=s3`, bucket `dreamcrm-uploads-prod`); Vercel
  Blob kept as fallback driver
- **AI: Anthropic API (direct)** — `lib/ai.ts` (+ inert Bedrock driver
  `lib/ai-bedrock.ts`, `AI_DRIVER=bedrock` for a future single-BAA move)
- **Zernio** — Google Business + social (IG/FB/TikTok/YouTube/LinkedIn) hosted
  OAuth, reviews, GBP listing sync, posting, metrics (`lib/zernio.ts`)
- **SMS: AWS End User Messaging + A2P 10DLC (machinery SHIPPED + ARMED;
  owner committed to AWS 2026-08-02 — docs/sms-provider-evaluation.md, incl.
  the same-day Twilio→AWS reversal record). `SMS_DRIVER=aws` is LIVE on App
  Runner; per-clinic sends unlock on that clinic's a2p_status='approved',
  so everything below waits only on the first real carrier registration.**
  Shipped: the consent spine (lib/sms-consent.ts +
  lib/services/sms-consent.ts — the ONLY writers of marketing_sms_opt_in;
  an opt-out is louder than an opt-in), lib/phone.ts E.164 (US-only,
  honest-null), the patient-keyed frequency cap (0143), and the full
  per-clinic A2P registration machine (0144; lib/sms-registration.ts pure
  state machine + lib/services/sms-registration.ts + the 6-hourly
  `sms-registration` cron + the one-form UI at /integrations/sms). Each
  clinic gets its OWN brand + campaign + 10DLC number — a shared platform
  number is carrier-prohibited shared-originator traffic. Slice 3a SHIPPED:
  lib/sms-segments.ts (pure GSM-7/UCS-2 segment math — the alphabet cliff —
  + htmlToSmsText) · lib/sms.ts deliverSms()/getClinicSmsIdentity (sibling
  of deliver(), NO platform fallback BY LAW — an unapproved clinic cannot
  send, typed refusal, unlocks on a2p_status='approved' exactly; segments
  counted into monthly_send_count, marketing labelled PROMOTIONAL) · the
  live twilio_sms branch in marketing-send (clinic-name prefix, STOP line
  when the composer didn't write one, 1.1s 10DLC pacing, org-level refusal
  short-circuits the loop, campaign_events rows carry recipient_phone).
  Slice 3b (inbound) SHIPPED: lib/services/inbound-sms.ts +
  /api/webhooks/sms (SNS envelope, ?token=$SMS_WEBHOOK_SECRET auth,
  always-200 on handled paths — SNS retries any non-2xx). STOP stops EVERY
  patient on the number + our confirmation (ops contract: pointing the SNS
  topic here happens TOGETHER with flipping SelfManagedOptOutsEnabled);
  START is the only path that clears a standing opt-out; ordinary replies
  thread into /messages via recordInboundMessage (channel 'sms', deduped on
  inboundMessageId). A bare number can't pass the family-safe name match,
  so an unknown sender is logged-and-dropped, never a minted chart; a
  shared family number threads to the liveliest existing conversation.
  The reminders CHANNEL CHOICE SHIPPED (2026-08-05): email stays the primary
  channel; the SMS fallback texts only where NO inbox exists (own email →
  guardian email → own textable phone → guardian's phone), only when the
  clinic's texting is live (getClinicSmsIdentity gates the scan, deliverSms
  re-enforces at send). A standing STOP silences even transactional texts —
  checked at the NUMBER level (numberHasStandingOptOut) to mirror how STOP
  is recorded; only START clears it. Copy is code-owned + GSM-7-safe BY
  CONTRACT (reminderSmsBody/familyReminderSmsBody in lib/types/reminders.ts
  — one smart quote flips a 160-char segment to 70); unconfirmed visits
  carry the same /c/[token] one-click confirm; a shared family phone gets
  ONE household text (the SMS twin of the email consolidation, no per-visit
  links); the manual drawer action's sms branch is live behind the same
  laws. AWS-side setup DONE (2026-08-05, scripts/setup-sms-aws.sh executed:
  IAM policy, SMS_WEBHOOK_SECRET, SMS_DRIVER=aws live on App Runner).
  DLR RECEIPTS SHIPPED (2026-08-05, migration 0145 provider_message_id on
  appointment_reminder_log + campaign_events): "sent" means handed to a
  carrier; only a DELIVERED receipt earns "delivered" (SUCCESSFUL = carrier
  acceptance = interim, never a receipt — lib/sms-dlr.ts pure
  parse/classify). Receipts ride the SAME webhook as inbound (configuration
  set `dreamcrm-sms` → SNS topic `dreamcrm-sms-events` → /api/webhooks/sms;
  deliverSms names the set when SMS_CONFIGURATION_SET is set, optional by
  design). A reminder receipt stamps deliveredAt (idempotent via the
  null-guard); a campaign receipt mints the sibling 'delivered'/'bounce'
  campaign_events row with the same attribution, deduped on the message id
  (lib/services/sms-dlr.ts, never throws). TEXTING KICKOFF AT ONBOARDING +
  THE INCLUDED BUDGET (2026-08-10): a new clinic's setup cards include
  `setup_texting` (ask-first, JSON answer → startSmsRegistration), and
  marketing texts ride an included monthly budget —
  `INCLUDED_MONTHLY_SEGMENTS = 2000` (env-overridable), `getSmsUsage`, and
  a typed 'over_budget' refusal in deliverSms that blocks MARKETING only
  (transactional reminders always send; fail-open on an unreadable count).
  Remaining: the post-approval SNS two-way wiring (printed by the setup
  script; needs a provisioned number) and the honesty flip LAST. Gmail
  OAuth for the staff inbox.
- **Insurance eligibility — RELEASED TO EVERY CLINIC 2026-10-03 (polish
  phase 6; runbook `docs/insurance-go-live.md`), BEHIND A SELF-SERVE ON
  SWITCH since 2026-10-05 (migration 0169 `clinic_profile.
  insurance_enabled_at`; null = off).** Off, `/insurance` is the INTRO CARD
  (`intro.tsx`, copy in `INSURANCE_INTRO`: what it does, what to know,
  one button — "Enable and set up" opens the NPI box, "Turn on insurance
  checks" flips it; owners/admins only, members read who can), the
  record hides the rail card + nudge, and `runEligibilityCheck` refuses
  `not_enabled` first. `enableInsuranceTool`/`disableInsuranceTool`
  (lib/services/insurance-eligibility/setup.ts) are idempotent and NOT
  narrated (a switch is a setting; the marker law keeps `report` to the
  Guardian); the live driver REQUIRES the NPI to turn on; EVERY clinic
  starts OFF (0170 reversed 0169's backfill — owner ruling: the checks on
  file were the owner's own admin-only tests, and a practice submits the
  setup once before the tool shows); only the demo self-heal stamps the
  demo. The "Turn off" link awaits the confirm dialog BEFORE its
  transition — awaited inside one, React 19 holds the dialog's render and
  the click dies (`tests/insurance/turn-off-dialog.test.tsx` renders the
  real ConfirmProvider to pin it). It previewed to platform
  admins only from 2026-09-30 (owner ruling: real clients exist); the gate
  is now "is this a clinic tenant" — `canUseInsuranceTool` in
  lib/insurance-eligibility.ts stays the ONE predicate every surface asks
  (page, actions, rail card + nudge), the module carries no
  `platformAdminOnly` flag, and `PREVIEW_CAPABILITIES` is empty (the
  mechanism stays for the next preview). Under the LIVE driver two rules
  bind, both enforced BEFORE any row or network call in
  `runEligibilityCheck` and surfaced through one shared read,
  `getInsuranceSetup`: READINESS — a live check needs the practice's NPI
  (`clinic_profile.npi`, or `STEDI_DEFAULT_NPI`); without one the page
  parks the form behind "Add your practice NPI to start checking", the
  rail card offers the same door, the service refuses `reason: 'npi'`
  (`needsPracticeNpi` is the rule) — and THE ALLOWANCE —
  `INCLUDED_MONTHLY_INSURANCE_CHECKS = 200` billed checks per clinic per
  clinic-local month (platform-env-overridable via
  `INSURANCE_INCLUDED_MONTHLY_CHECKS`, never per clinic), counted by
  `getInsuranceUsage` over `driver='stedi'` rows only (error rows count;
  sandbox/test rows are free), "12 of 200 checks used this month" in the
  header, `reason: 'over_allowance'` at the cap, FAIL-OPEN on an unreadable
  count. The demo rule's one honest exception: the demo org falls back to
  the LABELLED sandbox only where the live driver would refuse it for a
  missing NPI (`effectiveInsuranceDriver`). STEDI DRIVER (2026-09-30, the
  first real clearinghouse): `INSURANCE_DRIVER=stedi` + `STEDI_API_KEY`,
  with `STEDI_MODE=test` (default — a Stedi TEST key answers only their
  predefined mock requests, sample benefits, free, labelled "Test payer
  answer") or `STEDI_MODE=live` (a LIVE key, the real payer, billed per
  check, BAA first). `lib/stedi-eligibility.ts` is the PURE half (request
  builder, the `plans[].benefits` → EligibilityResult normalizer, AAA
  code mapping: member-not-found codes → not_found, 76 → needs_review,
  42/79/80 → a retryable throw) and `lib/services/insurance-eligibility/
  stedi.ts` the network half (payer search typeahead, NPI from
  clinic_profile.npi → STEDI_DEFAULT_NPI → the mock NPI in test mode). A
  carrier NAME is not a payer — "Delta Dental" is forty state plans, and
  "Blue Advantage" (72128) is NOT the state Blue Cross plan (00520) — so the
  form carries a payer PICKER (dental-first, payer id + a Dental / No-dental
  mark per row) and the driver refuses ambiguous names; a Blue-plan "not
  found" carries `BLUE_PLAN_HINT` (alpha prefix, Blue Advantage's own door).
  The demo org gets the SAME driver as every org (2026-10-01 — only a
  platform admin can act there, and a check is a deliberate click; the
  first draft's silent sandbox swap turned the owner's own test into a fake
  answer). The 271 normalizer was tuned against Stedi's own test-mode mock
  (Ameritas 007007007 / Falcon Dent 1985-06-07): coinsurance `percent` is a
  DECIMAL SHARE (0 → plan pays 100), frequencies ride `serviceLimits[].
  delivery` with `dates.service.start` as the NEXT eligible day (`nextOn`),
  a payer "name" can be a bare id (falls back to the picked payer), and a
  carry-over maximum shares the limitation rows with the real one. AAA
  41/43/50/51 (provider unknown) is a SETUP error naming the NPI, never a
  retry — the practice's NPI lives on the Business profile
  (`clinic_profile.npi`, Settings → Business profile).
  AWS-side enablement is ONE idempotent script, `scripts/setup-stedi-aws.sh`
  (sibling of setup-sms-aws.sh): stores STEDI_API_KEY in dreamcrm/app-secrets,
  merges INSURANCE_DRIVER/STEDI_MODE (+ STEDI_DEFAULT_NPI) and the secret ref
  into the App Runner service (a key swap alone FORCES a deployment — App
  Runner reads a secret once, at instance start), and REFUSES `--mode live`
  without `--confirm-baa`. Match the key to the mode — a live key under test
  mode is billed and mislabelled. **PROD STATE 2026-10-07: LIVE —
  INSURANCE_DRIVER=stedi, STEDI_MODE=live, the Stedi LIVE key** (the owner
  confirmed the executed BAA and the switch ran `--mode live --confirm-baa`
  after the first client's two real cards failed under the test key, which
  answers only the mock member). Every clinic's checks now reach real
  payers and bill the Dream Create account against the 200/month
  allowance; a practice needs its own NPI on the Business profile, and the
  Insurance page header names the one in use with a Change link to that box
  (`npi` on `InsuranceToolProps`, 2026-10-07 — the first client could not
  find it). From 2026-10-01 to 2026-10-07 prod ran STEDI_MODE=test with a
  TEST key.
  POLISH PROGRAM (2026-10-02, six phases toward the client reveal; Phase 1
  SHIPPED): every dollar part of `BenefitAmount`/`DeductibleAmount` is
  NULLABLE BY LAW — the normalizer derives "used" only when the payer stated
  both ends, keeps remaining-only answers, reads FAMILY rows and STC 38
  LIFETIME into `familyMax`/`familyDeductible`/`orthoLifetimeMax`;
  `describeBenefitAmount` is THE ONE HOME for the wording (and the only
  source of a ring's `fractionUsed`); cards carry `requestedByName`, a
  "Worth a re-check" pill past `VERIFICATION_FRESH_DAYS` (30), plan rules,
  and "Check again" on every answer; sandbox suffix `7777` = total-only.
  Phase 2 SHIPPED (2026-10-03, the design pass): the card is a SCOREBOARD —
  crown strip on surface-sunk, a `text-4xl` mono hero beside the kit's
  `ProgressRing` (drawn ONLY from `fractionUsed`, i.e. only when the payer
  stated both ends — the honesty law beats law 7), tier TILES with a local
  div fill bar, a real frequencies `<table>` whose Next cell is toned by
  date, warn chips for waiting periods / the missing-tooth clause, mono
  fact chips for family + ortho amounts; the form is three stepped
  sections; the recent list has a surface-sunk header, inset-ring selected
  row and a one-word driver pill. Local visuals live in
  `app/(default)/insurance/benefit-visuals.tsx` (two kit gaps noted: a
  labelled meter bar, a hero amount with ring). Phase 3 SHIPPED (2026-10-03,
  THE RECORD REMEMBERS THE CARD, migration 0167 `patient.insurance_detail`
  jsonb = `PatientInsuranceDetail`): stamped by every RECOGNISED check of
  the card on file and by Save / Add-as-patient (`source`), TRUSTED ONLY
  while its memberId equals `insurance_policy_number` (`detailMatchesOnFile`
  — PMS/portal/staff writers of the flat columns retire it without knowing
  it exists); `requestFromOnFile` merges it on that match so a dependent's
  re-check carries the payer + policyholder; `rememberCheckedCard` writes
  only the detail column; the rail card offers "Pick the payer in
  Insurance →" where a name-only card would be refused. Phase 4 SHIPPED
  (2026-10-03, THE DESK'S PAPER): `lib/insurance-summary.ts`
  `benefitsSummaryText` (pure; the honesty title is the LAST line by law),
  Copy summary + Print sheet on every good answer (`benefits-sheet.tsx`,
  print-isolated to `#benefits-sheet`, black and white, ≥12px), the rail
  card's History drawer over the last 10 checks deep-linking to
  `/insurance?patient=X&check=ID` (`getInsuranceCheckById`, org-scoped),
  the recent list at 50 with status FilterChips + search, focus moves to
  the card heading after a check. Phase 5 SHIPPED (2026-10-03, SCAN THE
  CARD): `card-scanner.tsx` + `scanCardAction` — photo → our storage →
  `readInsuranceCard` (the intake forms' metered OCR) → a PREFILL, never a
  check (the read carrier is the payer picker's QUERY; plan + subscriber
  are hints), photo kept on the record as an "Insurance card" document;
  and the INTAKE WRITE-BACK `writeBackIntakeInsurance` in
  lib/services/forms.ts — the three insurance `systemKey` answers fill the
  patient's EMPTY columns only (never overwrite PMS/staff truth) and stamp
  the remembered card `source: 'intake'`. Phase 6 SHIPPED (2026-10-03, THE
  RELEASE — the head of this bullet: the gate, NPI readiness, the
  allowance, the demo rule, the go-live runbook). THE VERIFICATION SHEET
  (2026-10-08, from the breakdown form the first client fills by phone):
  a 271 carries most of what that form asks and the first normalizer
  dropped it — so `EligibilityResult` grew `plan` (group number +
  employer + plan number + insurance type + calendar-vs-plan benefit
  year), `payerContacts` (the payer's phone/fax/email, a claims address
  off a related entity), `deductibleApplies` (PV/basic/major from the
  deductible row's note or its STC scoping), four more tiers
  (`coveragePct.diagnostic/perio/endo/oralSurgery`) plus the
  out-of-network side (`coveragePctOut`), `procedures` (ONE line per form
  procedure — `FORM_PROCEDURES`, ER exam → denture — with plan-pays,
  allowance, last/next dates and the code's own notes; `pctSource` says
  whether the payer priced the CODE or its CATEGORY, since most payers
  price categories and list codes only to exclude them — D9944 at the
  patient's full share is "occlusal guard: NO"), `replacement` (crown /
  denture windows in months + pays-on seat/prep, read from "PAID ON PREP
  DATE"), `ageLimits`, `downgrades` and `payerNotes` (every message,
  deduped, boilerplate stripped). The provider contract returns
  `{ result, raw }` and the raw 271 is kept on the row (`raw_response`,
  0178) so the next dropped field costs a code change, not a billed
  re-check. The printable sheet IS that form, line for line
  (`benefits-sheet.tsx`): the payer's answer where it answered, honest
  BLANKS where it did not (SSN always blank — nothing collects it), and
  the PAYER NOTEBOOK on the practice-level lines — fee schedule, in/out
  of network, pays on seat/prep, claims address, the phone that answers
  are facts about the PRACTICE'S CONTRACT, true for every patient on that
  payer and in no 271, so `clinic_payer_note` (0178; pure
  `lib/payer-notebook.ts`, service `payer-notebook.ts`, the card under
  the result) is written once per clinic per payer and fills them on
  every sheet. The result card shows the plan facts line, the extra
  tiers, a by-procedure table (only lines the payer said something
  specific about; category rates starred) and "Everything the payer
  said"; the copied summary carries all of it, caveat still last. The
  normalizer is pinned against Stedi's own Ameritas mock 271, captured
  through the live endpoint (`tests/insurance/fixtures/
  stedi-ameritas-mock.json`) — the plan name lives at
  `subscriber.additionalInformation.plan.name`, not `plans[].name`.
  THE FULL BREAKDOWN (2026-10-08, same day, migration 0179
  `insurance_verification.billed_checks`): one button on an active
  answer asks the payer for every code on the sheet — `BREAKDOWN_CODES`,
  the canonical code of each `FORM_PROCEDURES` line, with the dental STC
  riding along — in ONE request first (Stedi's mock honours several
  codes; a payer that honours every EQ answers in one billed check), then
  ONE request per code that came back without anything specific
  (`procedureAnswered`: a code price, a limit, a date or a note — a
  category rate alone is the plan talking), stopping at the month's
  allowance (`breakdownBudget`, fail-open) and never re-asking a non-
  billed driver or a non-active plan. ONE stored row carries the merged
  answer (`mergeBreakdown`: the per-code line replaces the base line, the
  plan-level money is never overridden by a repeat, notes union) plus the
  receipt (`BreakdownSummary`: mode single / per_code / mixed / capped,
  checks, answered keys, silent and failed codes) and bills as many
  checks as it took — the allowance now SUMS `billed_checks` rather than
  counting rows. The confirm dialog states the asks and the cost before
  anything goes out (awaited BEFORE the transition — the dialog law);
  the card wears "Full breakdown · N checks" with the receipt in words;
  the sheet's footer and the copied summary carry it. THE SHEET READS THE
  WHOLE 271 (2026-10-08, later the same day, from the first client's real
  Aetna answer — captured live and kept REDACTED as
  `tests/insurance/fixtures/stedi-aetna-ppo-redacted.json`, identity
  fields and the raw X12 replaced, every benefit row kept): the sheet had
  printed BLANK for a child on a PPO while 32 raw sentences filled the misc
  box, four causes. (1) Aetna stamps `coverageLevel: FAMILY` on every
  plan RULE — percents, frequencies, tooth scopes — because a rule is
  plan-wide, and the normalizer admitted only INDIVIDUAL rows there, so
  tiers and procedure lines vanished and the Full breakdown burned 16
  checks on lines it then threw away; the level is now read ONLY on
  dollar amounts (`pickAmount`). (2) "1 every 60 MONTHS" rides
  `serviceLimits[].delivery.frequency`, not `period` — unread, it printed
  "Crowns 1"; `deliveryOf` reads both and `periodWords` says "every 5
  years". (3) "2 remaining" + the last visit's date is a SECOND row on the
  same line (period REMAINING) and the dedupe threw it away;
  `frequencyRows` now MERGES rows per line (`remaining`, `lastOn`,
  `scope`, `sharesWith`, `noDeductible`) and STC-level pots get desk
  labels ("Diagnostic (exams & x-rays)"). (4) Every sentence is SORTED
  into the field it answers (`classifyMessage` — Aetna comma-joins
  several facts in one string, split only when every piece is a known
  kind): "Shares frequency with D0145,…" → `sharesWith`; "TOOTH NUMBER 01
  TO 32" → `scope` (`scopeWords` → "teeth 1–32"); "DEDUCTIBLE DOES NOT
  APPLY" on a category row → `deductibleApplies` by tier (STC 28
  adjunctive never speaks for basic; a plan-wide deductible applies to
  what the payer did not waive); "…COUNTER" and bare category words are
  payer-internal and vanish; network names → `plan.networks`; "Self
  Funded" → `plan.funding`; "CHLD TO 26" → `ageLimits.dependent`;
  `ageMaximum` under 99 → the fluoride/sealant/ortho ages; the plan name
  off the status row's `planCoverageDescription`; a dependent's plan
  dates off the dependent block; the ortho lifetime pot off a plan-wide
  row the payer merely labelled "Orthodontics"; `nonCovered` rows → "Not
  covered: …". `payerNotes` is now ONLY the unplaced sentences (the misc
  box: 32 → 1 on that answer). `lineFacts` in lib/insurance-eligibility.ts
  is the one home for the small facts' wording (scope · counts with · no
  deductible · N left this period), read by the card's sub-line, the
  sheet's history cell and the copied summary; the card and the sheet
  show the pots the payer counts BY CATEGORY beside the code lines, never
  instead; `procedureAnswered` counts the new facts. The sandbox lines
  carry every new field so the demo renders them. `prepareCheck` /
  `storeCheck` are the shared halves of both kinds of check in
  `lib/services/insurance-eligibility/index.ts`, so the two can never
  drift on who may ask. Pure half `lib/insurance-breakdown.ts`. How a
  REAL payer answers a multi-code 270 is still unverified — the first
  live breakdown on the client's payers is the test, and the receipt says
  which way it went. INSURANCE DISCOVERY (2026-10-08, migration 0180
  `insurance_discovery`): the no-card fallback. A patient with no card,
  or a dead one, used to mean phoning payers one by one; "No card? Find
  their coverage" (inside the form's "Their card" step, and the record's
  rail card when nothing is on file) asks Stedi's Insurance Discovery
  from demographics — name + DOB from the form, state + ZIP from the
  record, an OPTIONAL Social Security number that is sent for the search
  and NEVER STORED (the row keeps `hasSsn`, the box clears the moment the
  answer lands; many dental payers answer to nothing else). TWO STEPS BY
  DESIGN: discovery finds candidate CARDS (payer, member id, group, plan,
  dates, status word, a Dental mark, the matched name/DOB, whose name a
  dependent's policy is in — every one REVIEW_NEEDED by Stedi's own rule),
  a human picks one by comparing the name and birthday, and "Use this
  card" fills the check form so the benefits come through the one
  normalizer. Discovery never writes benefits. Its OWN allowance
  (`INCLUDED_MONTHLY_INSURANCE_DISCOVERIES = 20`, env
  `INSURANCE_INCLUDED_MONTHLY_DISCOVERIES`, fail-open) because a search is
  a dearer line than a check (Stedi lists $1.50 vs $0.30); its own confirm
  names the cost first (the dialog law). Gated like a check and in order:
  the switch, then LIVE ONLY (Stedi refuses discovery in test mode with a
  403, so `stedi_test` is refused in words and the rail card hides the
  door), then the NPI, then the allowance; the sandbox answers with
  deterministic labelled practice candidates (one card / two with an
  ended one / nothing, by name). A PENDING answer is polled three times
  (4s apart) then stored as pending with Stedi's id; "Check for results"
  resumes it (one poll, never a new billed search) and a day-old pending
  row expires into a plain error. Narrated under `insurance_check`.
  Pure `lib/insurance-discovery.ts` (validator, request body,
  response parser, ranking — active dental > active > unknown > a
  matching birthday, an ended plan last — `candidateToRequest`, the
  sandbox, the copy) · service `lib/services/insurance-eligibility/
  discovery.ts` · `discovery-panel.tsx` + `discoverCoverageAction` /
  `resumeDiscoveryAction`. How a real payer population answers a
  discovery, and whether the SSN is truly needed for dental, is the next
  thing the first live search on the client's patients will show.
  `lib/insurance-eligibility.ts` (client-safe types,
  validation, the status→tone contract, the honesty labels) +
  `lib/services/insurance-eligibility/` (provider interface, the
  DETERMINISTIC sandbox driver with documented steering suffixes, the
  service: validate → isDemo forces sandbox → ask → ALWAYS store a row,
  error rows included → narrate under `insurance_check`). Every sandbox
  answer renders a "Practice answer" pill (DESIGN.md: never an eligibility
  promise we can't keep). A real clearinghouse (X12 270/271) plugs in behind
  the same interface and needs an executed BAA first (docs/COMPLIANCE.md).
- **PMS: NexHealth Synchronizer (LIVE, THE one door — owner ruling 2026-08-19:
  the separate self-serve Open Dental connector path was REMOVED; OD practices
  ride the same bridge, and the OD-direct provider code stays INERT like the
  SES email driver).** `lib/nexhealth.ts` API
  client (reads on the v2 Accept header; ALL writes stamp
  `Nex-Api-Version: v3.0.0` — `return_existing_if_match` is silently
  ignored under v2, live-verified) + `lib/services/pms/nexhealth.ts`
  provider. Import covers patients (insurance, language, guarantor/family,
  SMS-consent signals), appointments (typed visit names), providers,
  operatories→chairCount. COST ENGINEERING: every call metered into
  `pms_api_usage` (0148) via `lib/services/pms/api-meter.ts`
  (DEFAULT_DAILY_CALL_BUDGET=60, fail-open), 105-min cadence gate in the
  pms-sync cron (~2h rhythm; pending write-ops override it; sandbox never
  budget-limited). WRITE-BACK v1 (off by default — the platform bind card
  flips syncDirection 'import'→'two_way'): slot-validated appointment
  creates (their engine picks operatory), patient creates w/ named
  missing-field refusal + duplicate-id recovery, cancel-only PATCH,
  `notify_patient=false` always, typed WAITING/NOT-SUPPORTED failure lanes
  (`settleWriteFailure`); round-trip verified against the sandbox both
  directions. REAL SLOTS: booking surfaces (public site + portal ONLY)
  offer a PMS-connected practice's actual open times —
  `getBookableSlotsForDay`/`isBookableSlot`/`insertAppointmentIfBookable`
  in `lib/services/booking.ts` (2-min cache, budget-guarded, degrades to
  the local hours+chairs engine); staff paths stay local. Demo org binds
  the NexHealth SANDBOX only; `deliver()` drops RFC-reserved test
  addresses. Economics + the whole build story: docs/onboarding-overhaul.md.
- **Deployed on AWS App Runner** (`us-east-1`). Canonical
  **https://www.dreamcreatestudio.com**; clinic public sites at
  `{slug}.dreamcreatestudio.com` (wildcard DNS + cert live) + optional custom
  domains. Merge to `main` auto-deploys (GitHub Actions → CodeBuild → ECR →
  App Runner).


---

## Module status snapshot — the long rows

## Module status snapshot (clinic dashboard)

Sidebar groups: **Daily** / **Growth** (workspace hub) / **Website** (workspace
hub) / **Business** (Payments · Shop · Integrations) + a pinned
**Settings** entry (card-grid home). **Since S3 (2026-10-05) a clinic's
sidebar shows the day-one six (Overview, Dream Team, Messages,
Appointments, Patients, Settings; Website and Integrations always) plus
what the practice has turned ON, and an "Add" group of the doors not yet
opened — each a `*_enabled_at` switch on clinic_profile
(lib/feature-switches.ts; `FeatureGate` in the module's layout renders
the intro card while off).** All modules are **live** — there are no
`status:'soon'` placeholders left. Deep implementation history per module:
`docs/HISTORY.md`.

| Section | Module | Path | Notes |
|---|---|---|---|
| Daily | Overview | `/` → `/dashboard` | (2026-10-26: the balances card and Today's chair branch on `getPmsLink` — connected / pending / none — rather than implying a PMS; the MTD trend compares against the SAME POINT last month, `clinicSamePointLastMonth`.) Morning-huddle: today's chair, attention cards, trends, activity feed, integrations-health banner, follow-up summary. Clinic-tz day windows. |
| Daily | Dream Team | `/dream-team` | **THE AI STAFF (2026-08-23, docs/ai-operations.md).** The sign-here stack of finished work waiting on a yes (moved here from the Overview, which keeps only a calm summons strip), the take-it-back grants strip, the status band ("Cycles" heartbeat + waiting / going out soon / handled last week), the veto RUNWAY with per-row Stop, GOALS ("more implant patients" — flavors every generator's prompt; service focus DERIVED from the practice's own service list), SANDMAN (the chief of staff in conversation — aggregates-only snapshot, a closed navigation registry, and a closed REQUEST registry that can only ask an existing generator to run now, so everything it starts still lands as a draft needing a yes), and the ROSTER of six specialists with last week's real numbers. |
| Daily | My Day | `/my-day` | Per-staff cockpit: my/unclaimed follow-ups, my conversations, today's schedule, collections nudge. Mirrored by the opt-in morning digest email (per-staff opt-out) — which since S7 (2026-10-06) also says what the machine did overnight, names one thing to do and what is still on the platform (`lib/morning-after.ts`), and goes out through a clinic's first week even when the to-do list is empty. |
| Daily | Messages | `/messages` (double-sidebar) | (2026-11-03: `thread_assigned` tells the assignee; an inbound message reaches the assignee directly and the fan-out includes members — a commented exception; an already-unread thread raises no second alert; the `oldest_unanswered` sort is real, default under `?unread=1`; the chip strip scrolls below `lg`; the tray pages 10 → 25 → 50 with Unread-only.) (2026-10-26: a failed scheduled message alerts its scheduler — `scheduled_message_failed`, Retry/Dismiss strip, `recordEngineFailure` under `scheduled_message`; an expired snooze is resurfaced by the followup-rules cron and wears "Back from snooze"; website-chat messages get the after-hours auto-reply BY EMAIL, `afterHoursReplyDelivery`.) Front-style unified patient inbox (in_app + email + inbound SMS — replies thread as channel 'sms' once a clinic's texting is live; the outbound SMS composer option waits on the honesty flip). Receipts (in-app read + email Delivered/Opened/bounce via tagged Resend webhooks, 2026-07-14), attachments, AI draft, quick-book, scheduled send, star/unread, auto-reply after hours. ACTIVITY MARKERS (2026-07-23): every automated touch (reminders, campaigns+opened, bookings/cancels w/ actor, review asks, balance nudges, surveys, forms) interleaves the thread as thin gray context lines — read-time merge (`lib/services/thread-activity.ts`, no new write paths, history backfills free); LAW: markers never bump unread/reopen/reorder and never render in the patient portal; runs of 4+ collapse; open/click signals attribute per-send; pre-history older than 14d before the first message trims (the patient timeline keeps it all). Gmail mailbox at `/inbox`. SUPPORT tab (2026-08-26): `/messages/support` — the clinic's one thread to Dream Create, anchored on `conversations.organization_id` (set = support marker; generic chats store NULL). Platform-authored messages render as "Support" 🎧 BY CONTRACT (never a person's name — pinned by tests/messaging/support-view.test.tsx); the platform works the same thread from Client Messaging under the clinic's name, and its New-conversation composer routes into the org thread rather than minting a parallel one. Both directions alert via the notification registry (support_message / support_reply, urgent). |
| Daily | Appointments | `/appointments` | (2026-11-03: a completed visit's footer and the agenda's toast offer "Book their next visit" when nothing follows it — `lib/next-visit.ts`, the patient's recall interval → the clinic cadence → 6 months; the reschedule guard passes the visit's REAL duration and the slot grid is shared, `components/appointments/slot-grid.tsx`; a `rescheduled` email with the one-click confirm; the lead drawer converts and books in one hop.) (2026-10-26: the New-booking drawer's patient picker is a debounced SEARCH, `searchPatientOptions`, never a 500-row select; the cancel dialog says the truth via `cancelNoticeFor`; "Send a see-you-soon note" on a confirmed visit; a website booking is an URGENT `online_booking` — it emails the desk with the clinic-local time + the facts to re-key it.) Agenda grouped by clinic-local day; window chips; aging borders; drawer (confirm/reschedule/cancel/no-show + review request); bulk actions; saved views; CSV call-sheet export. |
| Daily | Patients | `/patients` + `/patients/[id]` | Relationship record: glyphs, filters, saved views (promote-to-audience), tags, documents, merge, CSV import/export, bulk email/portal-invite. Detail: timeline (clinic-tz), needs-attention, notes, follow-ups. |
| Daily | Follow-ups | `/followups` | Assignable patient reminders board + smart rules (balance/recall/unconfirmed; hourly cron) + auto-rebook on no-show; sidebar due badge; ⌘K quick-add. |
| Daily | Leads | `/leads` | Contact-form triage: status chips, rot borders, convert-to-patient (dedupe), UTM attribution, CSV export. |
| Daily | Intake Forms | `/intake-forms` | v2: photo/insurance-card/conditional fields, OCR autofill, AI pre-visit summary, return-visit pre-fill, smart auto-send, completion reminders, Spanish, OD chart mirror, packets. |
| Daily | Insurance | `/insurance` | **RELEASED to every clinic 2026-10-03, behind a self-serve ON switch since 2026-10-05** (the intro card + "Enable and set up" → the NPI box → on; `clinic_profile.insurance_enabled_at`, 0169; `canUseInsuranceTool` = clinic tenant; NPI readiness + the 200-check monthly allowance under the live driver — docs/insurance-go-live.md). The eligibility lookup tool (2026-09-30, polished in six phases 2026-10-02/03: honest numbers, the scoreboard card, the remembered card, print/copy/history, card scanning, the release): type what's on the card (new or existing patient), get a benefits snapshot (max left, deductible, tiers, waiting periods, frequencies), save to the record or add as a patient (dedupe-aware). History in `insurance_verification` (0166); the patient record's rail card shows the latest + "Check now"; timeline kind `insurance_check`; ⌘K "Check insurance". Sandbox-driven practice answers until a payer connection is live. THE VERIFICATION SHEET (2026-10-08): the print sheet is the desk's breakdown form line for line, fed by the 271's dropped fields (plan/group/employer, payer contacts, deductible applies-to, seven tiers, per-procedure lines, replacement + pays-on, age limits, downgrades, every payer note) and by the PAYER NOTEBOOK (`clinic_payer_note`, 0178 — the practice's own contract facts per payer, written once); the FULL BREAKDOWN button asks the payer per code, budget-aware, one stored row billed as the checks it took (0179); since the first real Aetna answer the normalizer reads plan rules at any coverage level, merges a line's rows, and sorts every payer sentence into its field (scope, shared codes, deductible waivers, networks, funding, dependent age) so the misc box holds only what answers no line. INSURANCE DISCOVERY (2026-10-08, 0180): "No card? Find their coverage" searches the payers from name + DOB (+ state/ZIP, + an optional SSN that is never stored) and hands back candidate CARDS to pick from; picking one fills the check form — live driver only, its own 20/month allowance. |
| Growth | Growth (workspace) | `/growth` | ONE sidebar entry. Hub REDESIGNED 2026-07-26 (v3, "acquisition leads, two engines"): hero = New-patients scoreboard (trailing-4-week total + 12-week heartbeat via the once-unused `getNewPatientsPerWeek12` + per-channel "what's pulling them in" rows w/ honest connect states), band 2 = the reactivation funnel from `getRecallStats` (due&reachable → sent → opened → booked back + next-send/quiet-engine status line), number-first news cards w/ attention tones (leads to triage; reviews waiting on a reply — urgent when any 1–2★ via `lowStarNeedsReply`; social), utility footer (Audiences · queue · Analytics); New campaign = header primary → `/growth/outreach?new=1`. Sub-pages: `/growth/outreach` (the clinic recall dashboard — audiences/campaign funnels/auto-sends; component stays in `app/(default)/marketing/`, shared with the platform tenant), `/growth/outreach/queue` (tiered outreach queue), `/growth/campaigns/[id]` (the campaign editor; serves BOTH tenants — the clinic's campaign LIST folded into the `/growth/outreach` hub 2026-07-21, campaigns phase 3: history + funnels + the New-campaign modal live there, `/growth/campaigns` redirects clinic→hub w/ prefill params forwarded while the platform tenant keeps the standalone list), `/growth/audiences`, `/growth/reviews` + `/received` (**Google-first auto-loop**: completed visit → auto review request → Google; synced reviews auto-feature at `feature_min_stars`; private feedback; Facebook read-only; the ONLY testimonial manager; 1–2★ escalation), `/growth/social` (multi-platform composer, gated by connected channels not plan; hub door shows a connect prompt), `/growth/analytics` (scorecard + funnels + proof panels + GSC/GBP + social performance). Old paths (`/marketing/*` clinic surfaces, `/reviews(+/received)`, `/social-posts`, `/analytics`) are 308 stubs — notification-email deep links keep working. `/marketing` + `/marketing/pipeline` remain the PLATFORM tenant's marketing home (clinic hits 308 to `/growth/outreach`). Folded-area labels ride `FOLDED_AREAS` in `lib/modules/index.ts`; quick-create capability ids ('campaigns', 'blog') come from dashboard-shell. |
| Website | Website (workspace) | `/website` | **PATIENT FINANCING WIDGETS (2026-10-09, docs/financing-providers.md):** Website → Content → Financing is a provider CATALOG (`lib/financing-providers.ts`) — pick Cherry / CareCredit / Sunbit / Proceed / Alphaeon / LendingClub / Scratchpay / another, paste the ONE thing that provider hands out (Cherry's and Sunbit's per-practice slug or link; the others' per-practice apply link, host-checked), and the site builds the rest: the primary (first) partner's own widget leads `/payment-financing` (Cherry's full-page hero · calculator · how-it-works · FAQ via their `_hw` loader, built from the clinic's brand; Sunbit's pre-qualify frame), every card buttons to the apply link, and Cherry's floating "Pay over time" button paints on EVERY public page (bottom-left since 2026-10-12, below) through `PublishedSiteChrome.financingFloating` (derived from the published column, never the draft). NO RAW HTML OR SCRIPT IS EVER ACCEPTED — `parseFinancingPartners` re-validates every row on save and `CHERRY_WIDGET_SRC` is the only third-party script that can load. Same `financing_partners` jsonb (a draft column), no migration. ACROSS EVERY TEMPLATE (2026-10-12): the widget gets the template's REAL font names via `widgetFontsFromTemplate(def.fontCss)` (Cherry quotes what it is given — `inherit` became a font called "inherit"), the palette's `brandStrong` as its primary (it paints white on it), and the floating button sits BOTTOM-LEFT (`CHERRY_FLOATING_POSITION` — bottom-right is where every template's Call / Book stack lives), LIFTED above the chat bubble when it is on (`offset.y`) and above every mobile bar under `sm` (an author `!important` rule on the offset variable Cherry sets inline — measured in Chromium on all six templates, Cherry's bottom-left mode parks the button IN the corner), its z-index pinned to `CHERRY_FLOATING_Z_INDEX` under the chat widget (Cherry hardcodes 9999 on that mode), and the page shell collapsing when the script cannot load (`[data-cherry-shell]:has(#hero:empty)`); `tests/site-templates/financing-page.test.tsx` renders the page under every registered template and `e2e/financing-widgets.spec.ts` measures the button in Chromium. THE BOTTOM BAR INSET (same day): the chat bubble, the editor's draft banner and Cherry's mobile offset all add `--site-bottom-bar` to their bottom (`bottomBarOffset` in lib/site-bottom-bar.ts), which `BottomBarInset` in the site layout measures from every `data-site-bottom-bar` element — the full-width phone bars on cosmetic / hometown / pediatric carry it; a NEW full-width bottom bar must too, or the floaters land on it. ONE sidebar entry → the Shopify-style hub (v3 redesign 2026-07-24: the clinic's OWN homepage as a live scaled browser-frame hero via the beacon-free `/site/[slug]/tf/` route, setup ProgressRing + open checklist beside it — collapses to quiet quick-facts when done, SVG gradient area sparkline on the 30-day band; bottom half = three zones shaped like their contents: "What's happening" number-first news cards (Forms/Blog/SEO/Careers, no brochure copy) + a "Quick edits" dock (Hours/Services/Team/Photos — MODALS on the hub reusing the Content page's editors + scoped actions, hours live-instant / rest draft-staged) + a quiet utility footer (Design · Pages · Domain · Share links; Domain pill only off-neutral)), go-live checklist (real states only). Quick-edits UX law: the hub surfaces what a front desk changes weekly (hours, services, team, photos, ANNOUNCEMENT) as modals; day-one/rare surfaces (design, pages) demote to text links, editor stays the header primary. Announcement bar (2026-07-24, migration 0134 `clinic_profile.announcement` jsonb): a thin brand-deep strip above the header on every public page + template (rendered once in `app/site/[slug]/layout.tsx` via `components/clinic-site/announcement-bar.tsx`); LIVE-INSTANT (not a draft column) + self-expiring (inclusive clinic-local `endsAt`, resolved by pure `activeAnnouncement` in lib/types/clinic-content.ts); optional link sanitized (`sanitizeAnnouncementHref`, site-relative or http(s) only) at BOTH save and render. Sub-pages: `/website/editor` (the full-screen Studio — EditBridge, section modals, AI bar, page navigator, 🎨 Design picker; honors `?previewTemplate=`/`?page=` deep links), `/website/content` (THE plain-form home for site content — REDESIGNED 2026-10-15 as a RAIL AND ONE EDITOR (`content-workspace.tsx`): the rail lists every section with its honest state from the registry's `summary` ("9 services", "Not set yet"), a filled dot, an "Unsaved" pill and the completeness ring; the editor shows ONE section at a time with "See it on your site" (`sitePath`) and "Edit on the page" doors and its own save; every section stays MOUNTED (the settings-tabs law) and a save refreshes the server tree; below `lg` the rail is a strip whose active pill scrolls into view — the first cut's chip bar clipped "Financing" off the edge. Payment methods / financing / cancellation are three sections with one-column actions (`savePaymentMethods` / `saveFinancingPartners` / `saveCancellationPolicy`); deep links `?sub=` and `#id` still open the section. The client workspace receives `ContentSectionView` (plain fields) — the registry's `filled`/`summary` are functions and cannot cross the server → client boundary; the first cut crashed to the error boundary at every width while happy-dom stayed green. `CONTENT_SECTIONS` registry in `lib/website-content-sections.ts`). SERVICE ICONS (2026-10-22, from the first client's "we'd like different icons"): `ClinicService.icon` is ONE string in three shapes — `icon:<id>` (a curated line glyph from `lib/service-icons.ts`, ~36 of them, drawn as inline SVG in currentColor), an https URL (an upload, folder `service-icons`, drawn through `SiteImage`) or an emoji (the legacy shape) — and `components/clinic-site/service-icon.tsx` is the ONE renderer every template, the services index/detail pages and the dashboard's services list use; `EditIcon` in editable.tsx tags the slot (`serviceIcon:<id>`, EditBridge kind `icon`) so clicking the icon on the Studio canvas opens the shared drawer (`components/website/service-icon-picker.tsx`: Icons searchable by purpose / Emoji / Upload your own / No icon) and saves through `updateServiceIcon`; the services list opens the same panel from the row's icon button. `parseServices` keeps only drawable values. THE SERVICES PAGE'S OWN WORDS are copy keys (`services.heroEyebrow/heading/heroIntro/coreHeading/specialHeading`, same client: "provided by", not "at") and THE PHONE IS DASHED AT THE SITE BOUNDARY — `withSitePhones` in the loader formats bare-digit imports as `501-982-4447` (`formatPhoneForSite`) for sixty render sites at once; a number the practice spelled out is left as typed. THE HERO PHOTO'S EMPTY DOOR (2026-10-23): every template renders the `heroImageUrl` `EditImage` in its NO-PHOTO state too (`empty` → `data-edit-empty`, the bridge says "Add" not "Replace") — the Home Team wall around its plate, Established around its crest, Hometown as a `dc-edit-only` dashed tile — because three templates had rendered the slot only once a photo existed and the first client could not put a picture in the grey square; the conformance harness holds every registered template to it. THE STALE-TAB FREEZE IS CLOSED (2026-10-23): a server action is addressed by a per-BUILD id, so a Studio tab older than the running server had its next save REFUSED by Next (a thrown "Failed to find Server Action … older or newer deployment") and nothing caught it — "Saving…" forever, refresh to continue; 1,624 refusals in the prod log in 14 days. Now `run-action.ts` wraps EVERY awaited action in the Studio (a throw → `{ ok: false }`, `stale: true` for the redeploy case → the refresh prompt + an amber top-bar button), `lib/build-id.ts` is one id per build inlined into server and client bundles (`env.NEXT_PUBLIC_BUILD_ID`), the EditBridge's `ready` ping carries the server's id so a redeploy is prompted for one save later at the latest, and `/api/version` + `BuildWatch` in the DashboardShell offer one calm Refresh to any stale dashboard tab (focus + every 5 min; nothing reloads on its own). Source guards in `tests/studio/studio-source-guards.test.ts` fail CI on a bare `await <websiteAction>(` in the Studio, `/website/design` (template cards + brand color + hero media + intro video — since 2026-10-26 the second-hero and intro-video cards render only for a template whose `SiteTemplateCatalogEntry.media` declares the slot, else a note; every save rides `runAction`), `/website/pages` (unified page manager — `buildSitePagesIndex` live/needs-content rows, per-page copy-override editing via `saveInlineField`, Search-appearance meta editor), `/website/forms` (both LeadFormBuilders + chat-widget toggle + submissions glance), `/website/blog` (was `/posts`; platform org authors the marketing blog through it too), `/website/seo` (was `/seo`), `/website/careers` (was `/careers`; ATS + JSON-LD), `/website/domain` (auto-polling custom-domain card), `/website/share` (QR cards). Old paths 308 via route-level stubs (NEVER next.config — it would hijack public clinic-site paths pre-middleware). `/settings/clinic` is now the identity-only **Business profile** (names, contact/email sender, address, hours, timezone, logo + GBP sync/calendar feed) — `updateClinicProfile` is identity-only BY CONTRACT: a website column in its payload would be nulled on every identity save (tests/settings/clinic-actions.test.ts pins the exclusion). **Draft→Publish (2026-07-12)**: every website save STAGES to `clinic_profile.website_draft` jsonb (identity columns stay live-immediate) — pure core `lib/website-draft.ts` (WEBSITE_DRAFT_COLUMNS/merge/split/changes), server plumbing `lib/services/website-draft.ts` (`stageWebsiteValues` routes ALL writers: writeSection, AI edit, services picker, seoMeta); a verified editor sees the merged view via the overlay in `loadSite` + `getClinicThemeBySlug` (visitors never do; owner-facing DraftPreviewBanner pill on the site); Publish/Discard live on the hub (PublishCard) + Studio top bar; publish records ONE `__publish` history entry so undo-after-publish reverts live, while normal undo walks draftable columns back INSIDE the draft. Editing surfaces read `getEffectiveWebsiteProfile`; Pages/hub live-pills read the raw row on purpose. **Template gallery (2026-07-12)**: `/website/templates` — practice-type categories + style-tag filters + sort, one card per design with a LIVE scaled iframe of the clinic's own homepage in that template via the side-effect-free frame route `/site/[slug]/tf/[template]` (middleware stamps the `x-dc-template-frame` request header for that path; `resolveActiveSiteTemplate` honors it per-request for a verified editor, beating the preview cookie — six cards render six templates without clobbering; `isFrame` makes the layout suppress beacon/chat/banners/EditBridge). Catalog metadata lives on `SITE_TEMPLATE_CATALOG` (practiceTypes/styleTags/bestFor); the Design page slims to a current-design summary + gallery door; Apply stages `template` to the draft. |
| Business | Payments | `/payments` | Payments bundle. The money workspace (split out of Shop 2026-07-14; Weave/Pearly pattern): hub w/ KPI story (Outstanding → To reconcile → Payment plans → Recurring MRR) + Stripe status + doors → Online payments (`/payments/online`, reconciliation + deposits), Collections (`/payments/collections`, dunning + payment plans), Memberships (`/payments/memberships`; powers the site's /dental-plans page). Old `/shop/*` money paths 308. |
| Business | Shop | `/shop` | Pure commerce: hub w/ Orders + Coupons doors + Stripe Connect status + catalog + loyalty config. Storefront + checkout, orders/fulfillment, coupons + birthday codes, low-stock nudge, CSV exports; Recurring KPI drills into Payments. |
| Business | Integrations | `/integrations` | Catalog-driven marketplace + **feature bundles** (activating one surfaces its modules in the sidebar). PMS: **NexHealth Synchronizer (LIVE — THE one PMS door since 2026-08-19; platform binds, write-back off by default; detail page = the provider-neutral /integrations/pms sync dashboard, /integrations/open-dental 308s there). Since S4 (2026-10-06) the unconnected detail page is THE FRONT DOOR: the intro + one connect-request form (`lib/pms-connect.ts`, `pms_connect_request` 0173) that posts into the clinic's support thread, and the card reads "We're connecting it" while it waits; the roadmap tiles are folded under this one card.** GBP + socials via Zernio; Gmail; Stripe; texting is a live door — "Set up texting" → `/integrations/sms`, the card carrying the registration state while the carriers review. "Coming soon" is retired from the dashboard (law 3; a test holds it at zero). Social caps + paid add-on live here. |
| Settings | Settings | `/settings` | Card-grid home → 13 focused pages (clinic = the identity-only Business profile, practice, locations, portal, automations/emails, message-templates, team, apps, billing, account, notifications, security, feedback) + 3 redirect stubs (plans, reminders, seo → /website/pages). |

**Platform tenant** (`lib/modules/platform.ts`; sidebar sections Daily / Customers / Sales / Insights / Content since 2026-07-13; the redundant Marketing funnel row dropped; prospecting has a persistent sub-nav layout): overview, clinics (+ managed
provisioning + demo entry), client messaging, MRR/subscriptions (`/ecommerce/
invoices`), **partners** (`/partners`), sales pipeline, **prospecting**
(`/platform/prospecting` — Dream Create's own outbound engine, "The
Hunter": NPPES discovery (two-phase org NPI-2 → solo-dentist NPI-1 cursor
via `prospect_discovery_task.entity_phase`) → enrichment/scoring (incl.
brand capture: theme-color, icon, site name) → REACHABILITY
(`prospect_contact`: crawl finds every address on the site incl. team/about
pages, `lib/prospect-email.ts` classifies role + `prospect-email-verify.ts`
MX-verifies, best deliverable one mirrored to `prospect.email`; un-emailable
hot prospects surface in a phone-first queue) → segment-matched
AUTO-ENROLLMENT (`lib/prospect-segment.ts`: no-website / weak-website /
weak-presence → three pitch sequences; hottest-first, daily-capped, runs in
dry-run) → AI drip outreach → reply intent classification → CALL LIST with
instant bell+forced-email alerts + AI reply drafts (`prospect.reply_draft`)
→ CALL MODE (`/platform/prospecting/call-mode` — the anti-cold-call
cockpit: one card at a time, cached AI cold-call script per prospect
(`prospect.call_script` 0125, `lib/services/call-script.ts` — opener /
why-them / brush-off answers / ask / 20-sec voicemail; next card's script
prefetches during the call), email open/click warm signals, tel: +
prospect-local time, one-tap outcomes through logCallOutcome w/
auto-advance, inline demo-time booking via `bookDemoForProspectAction`,
best-time-to-call ordering + prospect-local window hints (`callWindowScore`),
and a 🎭 PRACTICE booth — rehearse against an AI playing that practice's
front desk, then get zero-shame coaching (`lib/services/practice-call.ts`))
→ SELF-BOOKING demo close (`prospect_meeting` + public `/d/[token]`,
token-IS-auth; prospect picks a slot from the owner's availability in their
OWN tz, both sides get an add-to-calendar link; reminders 24h out;
`lib/prospect-booking.ts` pure slot math, `lib/services/prospect-meetings.ts`;
ships booking OFF; when ON, every outreach touch from step 2 carries the
prospect's booking link) → AI demo prep brief (`/platform/prospecting/demo/[id]`) → CONVERT to a
managed clinic that BOOTS IN THEIR BRAND (captured theme-color/logo seeds
`clinic_profile`) → prospect-branded
presenter mode (demo_skin cookie overlay, zero DB writes: chrome branding,
8-beat keyboard panel w/ per-prospect gap callouts, `/demo/compare`
their-site-vs-ours in their brand color). A deliverability WATCHDOG
(`lib/prospect-deliverability.ts`, trailing-72h bounce/complaint) auto-pauses
live sending to dry-run on a breach; a daily hunt DIGEST
(`lib/services/prospecting-digest.ts`) + a hunt COCKPIT (`hunt-panel.tsx`,
last-24h activity + engine status) surface the machine. The DAILY WORKSPACE
layer on top (the owner's cockpit for driving sign-ups): a morning DAILY
BRIEFING (`daily-briefing.tsx`, next-best-action ladder), never-drop-a-lead
FOLLOW-UPS (`prospect.next_follow_up_at`), a per-prospect DEAL ROOM
(`lib/prospect-vendors.ts` — who we'd displace + consolidation ROI), the
editable BRAIN (`config.brain` — owner product-knowledge override + competitor
battle cards → `effectiveProductKnowledge`, fed into every prospecting AI), the
hunt COPILOT (`copilot-bar.tsx`/`lib/prospect-copilot.ts` — ⌘J natural-language
Q&A over a live snapshot; suggests engine actions, never auto-mutates), the
WIN/LOSS pipeline + learning loop (`getWinLossReport` + `lib/prospect-
learnings.ts` — captures why we lose, feeds "what's converting / top objection"
back into outreach above a min sample), and the TERRITORY map + focus mode
(`getTerritoryCoverage` + `lib/prospect-territory.ts` + `config.focus.state`).
**PROSPECT VERIFICATION + THE QUALITY SCORE (P-01, 2026-11-10 — the owner's
"a lot of the leads have disconnected numbers or are retired practices"):**
every prospect now carries a VERIFICATION map (`prospect.verification`
jsonb, one `{status, detail, checkedAt, source}` per signal) and a QUALITY
score (`quality_score` 0–100 / `quality_band` best≥80 · good≥60 · weak≥40 ·
parked, `quality_reasons` plain sentences; `lib/prospect-quality.ts`, pure)
that is NEVER blended with the opportunity score — the queues sort by
opportunity WITHIN the floor. The signals, each pure + stored: the Google
listing is MATCHED (`lib/prospect-match.ts` — name tokens / street+ZIP /
phone against up to three `searchText` candidates, `nationalPhoneNumber`
now in the mask; a miss records `places: no_match` and copies NOTHING of
the candidate — the old blind `places[0]` was how a retired practice came
to wear a live business's rating and website; a matched listing's phone
replaces the registry's, `phone_source: places`); business status
(CLOSED_PERMANENTLY → disqualified `closed`, CLOSED_TEMPORARILY → parked,
re-verified in 30 days); NPI liveness (`lookupNpi` in `lib/nppes.ts`, free —
deactivated / gone → disqualified `retired` with the deactivation date, a
moved location refreshes the address + phone); website liveness
(`lib/services/prospect-site-liveness.ts` — DNS / HEAD / GET, 6s ×2,
DreamCreateBot, robots honoured through `prospect-crawl-policy.ts`;
alive | dead | parked (registrar fingerprints) | redirected — a dead or
parked site is a retired-practice signal, NOT "no website"; since P-04 fix
pass IV the result carries its CAUSE — `dns` · `refused` · `http` ·
`invalid` · `timeout` on a dead, `parked`, and `policy` · `resolver` ·
`redirects` on an unknown — stored on `verification.website.cause`, so a
dead by TIMEOUT, which read nothing, can be told from a site that is
really gone (Y1)); phone validity
(`lib/phone-nanp.ts` NANP syntax → `invalid`; then the line type through
`lib/services/phone-validate.ts` — driver `PHONE_VALIDATE_DRIVER=aws` =
Amazon Pinpoint `PhoneNumberValidate` via `@aws-sdk/client-pinpoint`
(ON in prod since 2026-11-11 — `scripts/setup-phone-validate-aws.sh`),
~$0.006 a number, metered by the `phone_validate` month counter against
`budgets.phoneValidatePerMonth` (default 1,500); **the app role needs the
IAM action `mobiletargeting:PhoneNumberValidate`** — a refusal is ONE engine
strike a day and the pass fails open; unset = off, numbers are
format-checked only); and CALLER FEEDBACK, the strongest signal of all
(`PROSPECT_CALL_OUTCOMES` + `disconnected` / `wrong_number` / `closed` /
`gatekeeper`; `logCallOutcome` parks a dead number for good — it leaves
every dial queue — disqualifies a closed practice, and writes the `reach`
signal when a human picked up; keys 6/7/8/9 in Call Mode). THE FLOOR:
`config.qualityFloor` (default 60 at P-01, 70 since P-04; the settings
slider with live above/below counts) — `getPhoneQueue`, Call Mode's phone-first bucket and
`runAutoEnroll` serve only `quality_score ≥ floor` (an unverified NULL
never passes) AND a phone not in `BAD_PHONE_STATUSES`; hand-raisers and
promised follow-ups bypass the floor but never a bad phone (the call card
and Call Mode REFUSE a bad number as the dial target and say so). WHEN:
inline in every enrich pass (after Places, before the opportunity score —
`lib/services/prospect-verify.ts`), the RE-VERIFY SWEEP on the same cron
(never-verified live rows first, then older than 60 days, parked after 30;
batch 25; Places + phone checks metered, NPPES ≤50 a run), every re-enrich,
and the drawer's "Verify now". The `prospecting` engine-failure producer
(`reportProspectingFailure`, keyed on the PLATFORM org, one strike a day
per class: places_auth / phone_validate_auth / nppes_down / crawl_blocked;
the `prospecting` capability is meta — off the roster) surfaces on the
Engine view and the settings panel's phone-validation pill. UI: the table's
Quality column + Best / Good / Parked filters, the drawer's Verification
card (every signal's source and UTC-marked checked-at; "Verified" = every
core signal inside 60 days), the hunt tiles (Best in queue / Parked / Not
verified yet), phone standing beside every number. Migration
`p01_prospect_quality`.
**PROSPECT REFRESH, DEDUPE AND DECAY (P-03, 2026-11-10 — the list keeps
itself clean, nobody operates anything):** DEDUPE that cannot lose data:
the pure matcher `lib/prospect-dedupe.ts` keys on normalized phone (ten
digits), Google place id, and normalized practice name + ZIP5, chained by
union-find (A~B by phone, B~C by place = one group); the SURVIVOR is the
best `quality_score`, then the most recent `verified_at`, then the OLDEST
`created_at`; `lib/services/prospect-dedupe.ts` merges in ONE transaction —
re-points prospect_contact (a loser address the survivor already holds is
the same address and goes; moved ones lose `is_primary`), outreach_enrollment
(the loser's LIVE drip stops `stopped_manual/merged` when the survivor has
one — the partial unique index), outreach_touch_log, outreach_event,
prospect_call_log, prospect_meeting, prospect_suppression, practice_grade,
event_capture; fills every null the survivor had from the loser; never moves
the survivor backward (a hand-raiser loser carries its intent); stamps the
loser `status='merged'` + `merged_into_prospect_id`, NEVER deletes. A
converted row is only ever the survivor; two converted never merge. The
sweep auto-merges only EXACT pairs (same place id, or same phone AND same
normalized name; ≤25 a run); fuzzy candidates wait on the drawer's
"Possible duplicate of <name> · Merge" card (confirm BEFORE the transition,
runAction, the survivor's drawer opens). `survivorOf()` follows a merge chain
so a reply, a grader run, a conference capture or a signup to a merged
row's address lands on the survivor. The matcher also stands AT THE DOOR of
discovery (`filterAlreadyHeld` in prospect-discovery.ts): a registry row
that is a practice already held never becomes a second row. DECAY (pure
`lib/prospect-decay.ts`): a row in enriched|queued|contacted|call_list with
no human/outreach touch (GREATEST of a sent touch, a call, an inbound
event, intent, enrichment; else its birth) inside
`config.hygiene.staleAfterDays` (90), no future follow-up and no live
enrollment becomes `status='dormant'` with `dormant_from_status` and "No
touch since <date> UTC — resting" FIRST in `quality_reasons`; off every
queue, the board and the default table ("Resting" + "Merged" filter chips
carry counts). It WAKES on any new inbound signal — a call outcome (folded
into logCallOutcome's own write via `wakeSetSql()`), a reply, a demo
request / grader run, a conference capture — or a re-verify that IMPROVES
quality (`reconcileDormantAfterVerify`; an unchanged one keeps resting).
REFRESH: P-01's 60/30-day windows now live in `config.hygiene`
(reverifyAfterDays / parkedRecheckDays, same defaults; the sweep also takes
resting rows when room is left), and the DISCOVERY refresh re-sweeps ONE
finished territory older than `discoveryRefreshDays` (30) with the same
state × zip prefix, both phases from skip 0, NPPES ≤50 requests a run,
stamping `prospect_discovery_task.last_refreshed_at` — only new NPIs enter.
THE SWEEP `runProspectHygiene()` rides `/api/cron/prospect-enrich` after
the verification sweep (no new cron): merges → decay → refresh, every step
fail-open with the `hygiene` engine-failure class (one strike a run / a
day), day counters `dedupe_merge` · `decay` · `discovery_refresh`. UI: the
hunt panel's hygiene tile ("Merged 3 · Resting 41 · Refreshed TX 787xx",
UTC stamped), the table's merged rows say "Merged into <survivor>" with a
door, the drawer's merged banner / resting note / duplicate card, the
settings panel's two clocks (staleAfterDays, reverifyAfterDays). Every raw
statement is rendered through the real dialect in
`tests/prospecting/hygiene-sql.test.ts`. Migration `p03_prospect_hygiene`
(0195 on the merged schema). THE FIX PASS (2026-11-10, integrated after
P-01's two fix passes and P-02): the merge reads both rows INSIDE the
transaction under `FOR UPDATE` and guards both writes on `status <>
'merged'`; the NPI MOVES (cleared on the loser before the survivor takes it
— the unique index never holds it twice); the phone travels WITH its verdict
(`PHONE_GROUP` + the verification's phone signal — a disconnected number
never lands as `unknown`; A MERGE NEVER LOSES PROVENANCE, P-04 fix pass IV
Y2 + fix pass V Z1: whenever both rows hold the SAME number — whichever
row carries the caller, whatever landed (the same-number verdict take,
the fill of a verification-less survivor, or the survivor's own signal
kept) — the survivor's kept phone signal takes `sources` = the union of
both rows' voices, each row's signal sources AND its legacy
`phone_source` column (`phoneVoices` / `unionPhoneVoices`), the standing
recomputed from the union (`phoneStanding`, now in
lib/types/prospecting.ts; a bad status stays single_source), the
survivor's `alt` kept (the loser's when it has none) with its sentence,
and the column `caller` when EITHER side's was, else the recomputed
standing; nothing is written when the union adds nothing — so a typed-
number statement survives the merge on either side and the next verify
pass never replaces it; a loser's signal about ANOTHER number never lands
on a survivor that holds its own); a loser's LIVE drip is stopped, never re-pointed,
onto a terminal survivor (not_interested / disqualified / suppressed /
converted); a loser's terminal verdict is CARRIED onto a live survivor
(status, lostReason, outcomeAt, its own drip stopped `merged_<status>`) and a
terminal loser beside a clinic is refused (`loser_terminal`, skipped by the
sweep, not an error); the cold caller (P-02): a terminal survivor's slot is
freed, a loser's assignment carries only to an unheld live survivor, the
loser's is released, and decay never rests a row a caller holds
(`assigned_caller_id is null` in the predicate, `assignedToCaller` in the
pure rule). Every phone pre-filter compares the ten-digit KEY in SQL
(`tenDigitPhoneSql`: the sweep's group-by, the candidates, the door). The
matcher's name is `practiceNameKey` — two meaningful tokens or no name ("J &
J Dental" / "The Dental Co" never auto-merge on "dental"). The door
(`filterAlreadyHeld`) drops EXACT duplicates only; a fuzzy likeness enters so
the drawer can ask. `reconcileDormantAfterVerify`: a null prior is never
"improved", the resting sentence is handed over from before the pass rewrote
the column, and a missing one is regenerated from the last REAL touch; a
manual Re-enrich on a resting row reconciles the same way. A reply wakes a
resting row BEFORE the AI gate (a down classifier still wakes it); a row that
rested from `enriched` is not a reply source; a self-booked demo wakes
(`wakeSetSql` inside bookMeeting) and `booked_at` is a touch. Unsub, bounce,
open and click on an emailed id follow `survivorOf` and never flip a merged
row. Decay's UPDATE re-asserts the whole predicate. A territory refresh that
throws stamps the task with the error (goes to the back of the line) and
still strikes. Territory coverage buckets a resting row where it came from.
Copy reads the live clocks (the card's window, the tile's refresh days, the
parked sentence, "about every half hour"); the settings fields are typeable
(clamped at save); a refused merge shows `MERGE_REFUSAL_WORDS`; a merged
row's drawer offers no contact adds / re-verify / phone editor / demo
drafter. Tests: dedupe-service, dedupe-matcher, hygiene, hygiene-sql,
discovery-refresh, intent, hygiene-ui, quality, quality-ui, + the new
`hygiene-routes.test.ts` and `hygiene-readers.test.ts`.
**FIT AND FRESHNESS (P-04, 2026-11-11 — "only practices that need us, with
numbers we can stand behind"; the owner's rulings: chains and DSOs are OUT
and targeted later with other features; the quality floor rises to 70 now
that these signals exist; NO first-dial bucket — "clinics always answer
their phone"; what matters is that the number is ACTIVE and IS THAT
CLINIC'S number):** CHAINS OUT, three detectors, each a stored signal
under `verification.fit.*` with its source and UTC stamp (pure
`lib/prospect-fit.ts`; the list in `lib/dso-names.ts`): (a) a maintained
DSO / chain NAME LIST (`DSO_ENTRIES`) in TWO CLASSES (fix pass
2026-11-11): a DISTINCT brand (Aspen Dental, Heartland, Pacific Dental
Services, …) matches as a normalized whole-word sequence on the practice
name AND the NPI organization name AND the Google listing name
(`matchDso` — "Imagen" never catches "Imagenation", "DECA" never
"Decatur"); a COMMON-PHRASE brand (Gentle Dental, Dentistry for Children,
Perfect Teeth, Sage, Midwest, Monarch, Familia, Lone Peak, Smile Doctors,
Castle — words hundreds of independents carry) carries the brand's REAL
web domains (looked up, never guessed: gentledental.com — 42 North
Dental's "Gentle Dental of New England" — with InterDent's interdent.com /
gentle1.com,
dentistryforchildrenus.com, perfectteeth.com, mysagedental.com,
midwest-dental.com, monarchdental.com, familiadental.com,
lonepeakdentalgroup.com, smiledoctors.com, castledental.com) and matches
ONLY when the prospect's website host — the row's `website_url` or the
matched listing's `websiteUri` — equals or sits under one of them; a name
hit with no host corroboration is NOT a match, not even a weaker signal
("Gentle Dental Care of Smithville" at smithvilledental.com stays in the
pool); a pass that could not re-read the source a prior match came from
(no registry lookup, no listing answer) keeps that match and its
`priorStatus` (`fit.dso`); (b) a chain from OUR OWN DATA — the same website
host or the same ten-digit phone across ≥3 prospects at DIFFERENT
addresses (`fit.chain = {kind: shared_host | shared_phone, count}`; a
Facebook page, a Google site, a builder subdomain or a directory is never a
chain — `GENERIC_WEBSITE_HOSTS`); addresses are counted by ONE normalized
key (`addressKey` / `addressKeySql`: lower, the suite / unit / floor token
dropped, street words folded from one table, ZIP5, letters and digits —
'123 MAIN ST STE 200' / '787011234' and '123 Main Street Suite 200' /
'78701' are one address; AN EMPTY STREET IS NO ADDRESS (fix pass II, V8):
the key is NULL for a row with no `address_line1`, so `count(distinct …)`
skips it and a phone-only hand-added stub on a practice's line never makes
two real offices a chain; the size count's KEPT suite folds every
unit-like token to one spelling — 'STE 300', 'Suite 300', '#300', 'Unit
300' are one suite, 'STE 301' is another — V4); the host is lower-cased BEFORE the scheme strip
(an upper-case "HTTPS://" never becomes the host); MEMBERSHIP: a row
disqualified for retired / closed is not a practice any more and never
counts, a row disqualified AS A CHAIN still counts (idempotency), the
phone group drops a number the row says is not its own
(`BAD_PHONE_STATUSES`), a RESTING member is set aside like a live one
(`dormant_from_status` kept, the flag remembering `dormant`); the group
work is `sweepChains` in `lib/services/prospect-fit.ts` (two GROUP BY
queries over `websiteHostSql` / `tenDigitPhoneSql`, HAVING count(distinct
address) ≥ 3, rendered for real in hygiene-sql.test.ts), step 1 of
`runProspectHygiene` on the enrich tick — AFTER the exact-dedupe merge, so a
duplicate spelling is folded before addresses are counted — fail-open, day
counters `chain_flag` / `chain_restore`; THE UN-FLAG: a row the sweep
flagged (no override, no DSO name) whose group no longer meets the
threshold is RESTORED by the same sweep (`fit.chain.status='cleared'` +
`clearedAt`, reported as `restored`, the hunt tile's "N restored today";
the candidates are read IN SQL — `chainUnflagCandidateWhere`: jsonb path
predicates for a sweep flag with no override and no DSO match, oldest
`updated_at` first, the 500 cap on the FILTERED set, so a DSO-named row
never takes a slot — V7);
(c) PRACTICE SIZE from the registry — for an NPI-2 organization the NPI-1
dentists at the same street + SUITE (`searchDentistsAtAddress` in
`lib/nppes.ts`: ONE request per org, the ZIP's dentists keyed on
address_1 + address_2 with the suite KEPT — six solo dentists in suites
101–106 of one building are each solo — its own `FIT_NPPES_PER_RUN = 50`
cap so the liveness lookups are never starved, re-searched after 180 days
for a COMPLETED count only; a failed search or a capped ZIP page that
could hide the group stores `fit.size = {unknown, retry: true}` and is
asked again on the next pass; a capped page never yields solo or small;
≥5 → `fit.size = group`, DEPRIORITISED (−10 opportunity) never excluded —
"deprioritised" means the −10 may drop a 60–69 group practice below the
hot / warm band that gates the owner's phone queue, the My Day phone-first
list and the auto-enroll pool (gates that predate P-04 and apply to every
cool row), while P-02's caller pool (the quality floor only, no band gate)
still serves it (V3, accepted); an
individual NPI is `solo` without a request; the authorized official's
title — owner / dentist / DDS / DMD vs CEO / VP / director / manager —
corroborates in the sentence, never decides). A DSO or chain hit →
`status='disqualified'`, `suppressed_reason='chain'`, the plain sentence
("Part of Aspen Dental — a chain; we'll target chains later"), enrollment
stopped through P-01's hold (`verify_chain`), the system follow-up it
clears REMEMBERED on the signal (`priorFollowUp`), released from any caller
(P-02's `releaseIfUnservable` — the enrich pass's disqualified branch now
calls it too); retired and closed outrank chain. THE ONE RESTORE
(`restoreChainFlagged` — the drawer's "Not a chain" stores
`fit.chainOverride`, never re-flagged by the pass or the sweep; the sweep's
un-flag stamps `cleared`): the row returns to the status it had before the
flag (else `enriched`; a resting row back to resting with its origin and
the resting sentence regenerated from the last touch), quality recomputed
from the stored signals, the drip the flag stopped RESUMED
(`resumeChainStoppedEnrollment` — the latest `stopped_manual` /
`verify_chain` enrollment, only while no live one exists), the system
follow-up put back (due now if its time has passed) ONLY when the row
holds no follow-up — a callback a human promised while it sat aside, or
one a merge carried onto it, is never overwritten (V10). A merge honours
the override on EITHER side (`mergeProspects`): the survivor keeps it,
never inherits a loser's chain flag, keeps its own status, and a
chain-flagged survivor that receives the override is restored through the
one restore — ranking, inside the transaction, by the status the restore
will return it to, never by 'disqualified' (V11): the loser's further
status becomes the restore's `atLeast` (`STATUS_RANK` in
`lib/prospect-dedupe.ts`, shared by the merge and the restore), the
loser's intent carries, and the loser's cold caller is handed over
against the RESTORED row after the transaction (P-02's one predicate),
else released with the cooldown. THE RESTORE RUNS AFTER THE COMMIT, so
it is never allowed to throw out of the merge (fix pass III, W8): a
restore that fails (the config read, a connection error on its update)
is caught and recorded as a strike on the ledger through the engine's one
door — `reportProspectingFailure('hygiene', now, {step:
'restore_after_merge', prospectId, loserId, error})`, one line of context
beside the class — and the hand-over path ALWAYS runs: against a
still-disqualified row it refuses and writes the cooldown, so the
loser's caller is never lost silently; then `releaseIfUnservable`, and
the merge result is returned normally. The owner's "Not a chain" on the
row finishes the restore.
The Fit card says "Chain — set aside" (with "Not a chain") ONLY for a row
that is disqualified / chain; a row that merely carries the signal (a
customer, a row that said no) reads "Chain signal noted — kept where it
is". A verify pass whose fit read MOVED (size, new practice) on a row that
already carries an opportunity score RESCORES it from the stored inputs
(`rescoreOpportunity`, pure) — the −10 the card promises is real without a
re-enrich. "NEEDS US" GETS WHAT WE ALREADY FETCH (`lib/prospect-scoring.ts`,
the weights in its header; never a new request): the COMPETITOR STACK —
booking widgets and review / messaging engines fingerprinted on HOSTS and
nothing else: the host of every `<script src>`, `<link href>` and `<iframe
src>` (whatever the tag's type) and of every SCRIPT-SHAPED URL inside an
inline script body ONLY when that body is JavaScript — the HTML spec's
JavaScript MIME essence list in full (text/javascript,
application/javascript, application/x-javascript, text/ecmascript,
application/ecmascript, the x-ecmascript / x-javascript variants,
text/jscript, text/livescript, text/javascript1.0–1.5), `module` and the
empty type, a `;charset` suffix tolerated (`isJavaScriptScriptTag`; fix
pass III W5 — a 2010-era `application/x-javascript` widget loader is
executed by every browser and is fingerprinted like any other); an
`application/json` hydration payload or an `application/ld+json` block
carries the page's copy and is skipped (V12), and so is a JavaScript body
whose leading text is a known HYDRATION SINK — `self.__next_f.push(`
(Next's App Router flight payload), `window.__NUXT__`,
`window.__remixContext`, `window.__INITIAL_STATE__` /
`__APOLLO_STATE__` / `__PRELOADED_STATE__`, `window.__NEXT_DATA__`,
`__sveltekit` (`isHydrationSink`, W6); in any other JS body a URL token
counts ONLY when it is SCRIPT-SHAPED — its path ends in .js / .mjs, or
it sits within 120 characters after `.src`, `src=`, `src:`, `import(`,
`createElement('script')`, `loadScript(` or `appendChild(`
(`isScriptShapedToken`, W6): a bare
`"https://www.nexhealth.com/practices/x"` string a script renders, or a
config endpoint in a `window.__cfg` object, is not an install — each
pattern matched
at a label boundary ("localmedia.com" is not LocalMed; "we moved off
NexHealth" in a blog's JSON-LD or a hydration payload is not an install;
`detectStack` in `lib/prospect-signals.ts`:
NexHealth · Zocdoc · LocalMed · Weave · Solutionreach · RevenueWell ·
Birdeye · Podium · Dentrix Ascend · Curve · Lighthouse 360 · Flex · Yapi ·
Swell · Doctible · Demandforce · Jane · Modento → `enrichment.stack`,
accumulated across the crawl's hops) — a modern stack LOWERS opportunity
(−5 a tool, floor −15, "Already on NexHealth + Birdeye"), none and no
booking RAISES it (+6, "No booking widget, no review engine — a phone
number is their only door") — ONLY for a page somebody read (`stack: []`);
a robots.txt refusal stores `stack: null` (unknown) and earns nothing; a
page that could not be read — a timeout, a reset, ANY non-2xx answer
(`fetchPage` returns null on all of them) — is stored the same way with
`error: 'fetch_failed'` (`unreadCrawlSignals` — never a null `enrichment`
the card is blind to). AN UNREAD CRAWL CLAIMS NO PAGE FACT (fix pass III,
W4 / W7): the stub's zeros (mobileViewport false, bookingWidget false,
socialLinks {}, pageWeightKb 0, builder null) are not observations, and
`crawlWasRead(signals)` — the ONE gate, beside the type in
lib/types/prospecting.ts because the demo gaps, the brief prompt and the
track router run client-safe where the server-only
`unreadCrawlSignals` cannot be imported — is what every reader asks
first: the enrich pass hands a stub to neither the AI verdict nor the
heuristic (`heuristicVerdict` judges an unread crawl like no crawl; no AI
call for a robots refusal either), the drawer's Online presence rows
become one line "Site not read — <the Fit card's reason>" and its deal
room reads not crawled, the demo prep page shows one neutral "Site not
read" pill (never an urgent "Not mobile-friendly" / "No online booking")
and never calls the practice healthy, `deriveDemoGaps` emits no signal
gap (so the prospect-facing demo skin's weaknesses carry none),
`buildDemoBriefPrompt` tells the model "site not read (robots.txt refused
crawlers | the site could not be read)", `suggestDemoTrack` answers as
for no crawl, and the compare page's stale year, the practice grade's
findings and facts block and the grader's verdict ride the same gate;
the Fit card's "Not read" names the reason: "Their robots.txt refuses
crawlers — we never read the page" / "The site could not be read when we
looked — Re-enrich tries again" (true for a timeout AND a bot wall's 403
— W7; never "did not answer") / the older-crawl wording only with no
error and no stack read, and claims no builder for an unread crawl
(V13); the BUILDER (ProSites · PBHS · Officite · TNT
Dental join Wix · Squarespace · GoDaddy · Weebly · WordPress; DIY +5,
template vendor +4; `BUILDER_LABELS` for the UI); the NEW PRACTICE from
the registry (NPPES `enumeration_date` < 18 months → `fit.newPractice =
new`, +8 with a website, +4 without, "Opened Jun 2025 — no website yet is
normal; now is the moment"); a practice WITH a website never beats one
without (cap 89). AN UNREAD SITE IS NEVER "NO WEBSITE" (fix pass IIIb,
X1): a practice with a KNOWN URL nobody read — a budget-skipped crawl, a
robots.txt refusal, a fetch that failed or answered non-2xx, and (fix pass
IV, Y1) a liveness `dead` whose cause is a TIMEOUT (`siteGoneWasRead`
reads `verification.website.cause`: a dead by dns / refused / http /
invalid, a parked page and a dead stored before the cause was kept WERE
read and keep the no-website / parked verdict; a double timeout read
nothing — and so did a cause-less legacy dead whose detail is the probe's
own "timed out twice", which survives wherever a later probe does not
re-stamp it (site checks paused, a probe answering unknown) — fix pass V,
Z2) — gets an
honest UNREAD verdict from `heuristicVerdict` (`{hasWebsite: true,
websiteRead: false, websiteQuality: 0, …, summary: 'Website not read.'}`;
`websiteRead` is absent — read — on every AI verdict and every heuristic
from a read page; `isVerdict` unchanged), and `computeOpportunityScore`
takes its own branch between no-website and weak-website:
`OPPORTUNITY_WEIGHTS.unreadWebsiteBase` (60, "Website not read — quality
unknown"), the Google adjustments only (few reviews +4, a weak rating +4;
an unknown rating earns nothing), the registry's new practice at the
conservative +4 under the "still setting up" sentence (the "no website
yet" sentence would claim what we did not see) and the group −10; every
website-derived branch is skipped (no website tier, no booking +5 / +14,
no noStack +6, no stack penalty, no builder +5 / +4), the cap stays —
never 92 "No website at all" for a site that exists, never "Weak website
(0/100)" from a placeholder. `rescoreOpportunity` keeps the branch while
the stored verdict is unread; the next crawl that READS the page replaces
the verdict through the normal enrich path. Every reader of the verdict's
quality or summary asks `isWebsiteUnread` first and says
`WEBSITE_NOT_READ` ("Website not read — quality unknown"): the drawer's
"Why this score" block, the demo prep page, the demo brief prompt ("do
not describe or judge their site"), the segment router (`weak_presence`
— the one pitch that claims nothing about the site — never
`weak_website` on a 0), the call script's angle (`unreadWebsiteAngle`:
"do not describe or judge their site", never "the site is fine" /
"dated"), the demo track router (never the rebuild story on a 0);
`deriveDemoGaps` sees `hasWebsite: true` and raises no "No website at
all" gap; the practice grade reads a verdict only from a read page.
LIVENESS FROM THE LISTING: `places.reviews` and
`places.regularOpeningHours` ride the SAME Places call (the dearer SKU,
accepted; never a second request) → `verification.reviews = {status:
recent ≤6 months | quiet ≤18 | stale | none (the listing counts ZERO) |
unknown (no dates, or a null count), latestAt, hours}`. THE SAMPLE IS A
LOWER BOUND (fix pass): Places returns at most five reviews by RELEVANCE,
never the newest, so the sampled latest is at least as old as the true
latest — "recent" is proof of life (10), "quiet" earns max(6, the count
rule), "stale" earns the P-01 count rule (never a cost; the sentence says
"Google's top reviews are all older than <month>"); NO SIGN OF LIFE is the
listing counting zero reviews AND stating no hours AND the practice not
being NEW in the registry → "Google shows no sign of life — no reviews and
no hours on the listing", band at most WEAK (`NO_LIFE_CEILING 59`); a
stale sample never drives the ceiling; a new practice with no reviews yet
reads "expected for a practice this new". "THAT CLINIC'S NUMBER" — THE TWO-SOURCE RULE (`phoneStanding` in
prospect-verify.ts, pure): who states the number we keep —
`verification.phone.sources ⊆ [nppes, places, caller, carrier]` (the
registry's current number from this pass's lookup, else the prior signal
while the number is unchanged; the matched listing's; a human who typed or
reached it; the carrier saying in service) — and its standing:
`corroborated` when two non-carrier voices agree (the registry and the
listing, ten digits; a human who typed or reached it counts as a voice) OR
the carrier says in service AND at least one of them states it OR a human
reached the practice on it; `single_source` otherwise — the CARRIER ALONE
is never corroboration (fix pass, G.1: "in service" says the line rings,
not whose it is; the card then reads "The line is in service — no source
yet says it is this practice's number"), and A BAD NUMBER HAS NO STANDING
(fix pass IV, Y3): a number in `BAD_PHONE_STATUSES` — invalid,
disconnected, wrong number — is `single_source` whoever listed it (the
predicate itself, not a fallback), so a caller's verdict that carries
both voices after W3 never reads `corroborated`; the Verification card
words such a signal as a VERDICT, never as sources that "list" it — "A
call said this number is wrong — the registry listed it", "A call found
this number disconnected — Google listed it", "The carrier database says
this number is not assigned — the registry and Google listed it"
(`badNumberLine`; the clause after the dash names the listing voices and
is left out when only the call spoke). A logged REACH outcome
(`applyCallerFeedback`) corroborates the number whatever its prior
standing — `caller` joins the sources, standing corroborated, phone_status
valid, phone_source corroborated, the signal the caller's so the next pass
keeps it; the latest human word wins over an earlier caller verdict. `phone_source` now carries the STANDING (`corroborated` |
`single_source`; `caller` is still written by the hand-typed number and a
reach on an invalid number; `nppes` / `places` are legacy values read as
one source). Quality: carrier in service + line type 25 (as before);
corroborated by agreement 20 (`QUALITY_WEIGHTS.phoneCorroborated`);
single-source 12 (the well-formed credit, as before) with the card sentence
"Only one source lists this number — turn on the line check to confirm it"
when the line check is OFF (`lineCheck: off | skipped | done` on the
signal). A caller-provided number is never replaced by the registry or the
listing — THE GUARD IS DURABLE (fix pass III, W3): `callerProvided` is
true whenever the prior signal's `sources` name the caller, OR the
column reads `caller`, OR the row is a typed-before-the-stamp one (a
phone, no source column, no NPI; `addManualProspect` stamps
`phone_source='caller'` at the write), and EVERY writer of
`verification.phone` preserves `sources` — `applyCallerFeedback`'s
verdict branch (wrong number / disconnected) writes `sources:
union(prior, 'caller')` exactly as its reach branch does,
`updateProspectPhone` writes `['caller']` (a retyped number is a fresh
statement), the verify pass carries the prior sources while the number is
unchanged, and the dedupe merge (fix pass IV Y2, fix pass V Z1) gives the
survivor's kept same-number signal the UNION of both rows' voices —
signal sources and legacy columns, whichever row carried the caller and
whichever signal was kept — keeping the column `caller` when either
side's was — so neither a verdict logged after the column has turned to
`single_source` nor a merge with the discovery's twin, in either
direction, can turn the guard off and let the listing's number replace
the typed one. When the matched
listing lists a DIFFERENT number for such a row, that number is kept on
the signal (`verification.phone.alt = {number, source: 'places', at}`)
and the detail says "Google lists (404) 555-9999 — kept the number you
typed" (`listingAltNote`, the one writer of the sentence), so a typo has
a trace on the Verification card (V2). THE ALT IS A FACT ABOUT THE
LISTING, carried the way the listing signal and the sources are carried
(W1 / W2): the caller-stands branch (a wrong number, a disconnected
line, a reach — a confirmed wrong number that cannot be replaced is
exactly where the trace matters most) keeps the human's signal AND
attaches this pass's alt + the sentence when the listing was re-read and
differs; a pass that did NOT re-read the listing (no budget, no key, a
503) or whose matched listing states no ten-digit number carries the
stored alt and its sentence forward (one sentence, never two —
`withoutListingAltNote`); only a lookup that CLEARED the listing or
found it AGREEING drops it; a caller's own write (a verdict, a reach)
carries the alt and its sentence too, and a retyped number
(`updateProspectPhone`) starts a fresh signal without it. A
human REACH on a carrier-validated line keeps the carrier's line facts:
`applyCallerFeedback` never touches `phone_line_type` /
`phone_validated_at`, and the next pass's caller-stands branch carries them
into its patch, so the record reads "Phone validated: landline" (25) plus
the reach (5) — 95 → 100, never 95 → 87 (V9). CALLERS STEER FRESHNESS — ONE PULL PER NEW
CLOSED CALL, NOTHING MUTATED BACKWARDS (rebuilt in the fix pass): a
territory (state × zip3) with ≥3 DISTINCT practices logged `closed` /
`disconnected` inside 30 days (`hotTerritoriesQuery` — a join of
prospect_call_log to prospect, GROUP BY state, substr(postal_code,1,3),
HAVING ≥ 3, cast; it also carries the closed-only count and the NEWEST such
call) has its discovery refresh pulled forward
(`pullForwardHotTerritories`) when its state is enabled, its tasks are
not already pulled, and the territory's last sweep —
`COALESCE(last_refreshed_at, updated_at)` — is OLDER than that newest call
(`pullForwardWhere`, cast; the pure twin `territoryPullDue`): the pull
stamps `prospect_discovery_task.refresh_pulled_at` /
`refresh_pulled_reason` and NEVER touches `last_refreshed_at` (a refresh
that happened — the tile's "last refresh" — is never a pull);
`refreshStaleTerritory` selects a territory that is naturally due OR
pulled (`territoryRefreshDueWhere`), pulled first unless its pulled
refresh already threw (`territoryPulledFirstSql`), and on success stamps
`last_refreshed_at = now` and clears the pull — so the same three calls
never pull the territory again and a fourth closed call later does; the
reason tells the truth about the mix ("3 closed practices this month", "3
disconnected numbers this month", "2 closed, 1 disconnected this month");
step 3 of the hygiene pass, before the refresh step so the same tick
re-sweeps it; day counter `refresh_pull`; the hunt tile shows the line only
while the pull is set AND the territory's state is enabled
(`earlyRefreshWhere` — a pull stamped on a state since turned off is
nothing anyone is refreshing; V6). THE FLOOR → 70
(`PROSPECTING_DEFAULTS.qualityFloor`; a stored config keeps its value; the
settings slider shows "recommended: 70" beside the value). UI (platform
voice): the table's "⛓ Chains" chip + count (hidden by default like
Merged — the default list excludes `suppressed_reason = 'chain'`; the
status cell carries a "Chain" pill), the drawer's Fit card (DSO / chain /
size / new practice / stack / builder with sources and UTC stamps; the
"Not a chain" button — confirm BEFORE the transition, runAction), the
opportunity reasons naming the stack and the builder, the Verification
card's phone line naming its sources ("Stated by NPI registry, Google
listing — corroborated"), the reviews row, the hunt panel's "Chains
removed: N" tile (with "N restored today" after an un-flag) and the
early-refresh line in the registry's warn ink (`TONE_TEXT.warn`); the
territory coverage (`getTerritoryCoverage`) leaves every disqualified row
out of a state's total and counts hot / warm exactly as `getBandCounts`
does (`BAND_COUNT_EXCLUDED_STATUSES`). Migration `p04_prospect_fit`
(0196 on the merged schema: the two pull columns — everything else rides
the existing jsonb and text columns). Tests: fit, fit-service, fit-ui, the
P-04 matrices in score / quality / crawl-signals / verify / enrich /
hygiene / hygiene-sql / nppes-parse / config, migrations/p04-prospect-fit;
the fix pass's pins ride the same files plus call-feedback,
dedupe-service and hygiene-readers; fix pass III's unread-crawl pins
ride demo-prep-page, demo-brief, demo-mode/demo-gaps and
demo-mode/demo-tracks too, and its strike context journey/engine-failures.
**THE EMPTY QUEUES AND THE JUNK LIST (2026-12-08 — three owner-reported
bugs, one PR; no migration).** (1) GRADER JUNK. Robots posted random
strings to the public grader ("g4Xwv1Nwlu" / "mTiimv4E66" / "AF"); each
bought a Places lookup, a `call_list` hand-raiser and three emails to a
stranger's address, and two hundred of them buried the owner's "call
first" list. `lib/grader-junk.ts` is THE ONE DEFINITION of "not a
practice" — shape only, no dictionary: a state that is not a state, a city
with a digit or two case humps in one word, a name that is ALL
keyboard-noise tokens (measured: ~99.9% of the generator's output refused,
no real practice / city in the pinned lists). Four readers: the form
action (`app/(marketing)/grade/actions.ts`) refuses BEFORE the limiter or
any spend, in words that name the field, and adds a per-ADDRESS limit
(3 reports / 24h, keyed on a digest — the robots rotate IPs, not victims);
`runPracticeGrade` mints a stranger UNLESS WE LOOKED AND FOUND NOBODY
(Google answered and matched no listing AND no website answered — an
outage or a missing key is not an answer, the visitor is minted; someone
already in the pipeline is linked regardless); `getCallList` over-fetches
and drops junk at read time; `sweepGraderJunk`
(`lib/services/grader-junk-sweep.ts`, first on the enrich cron, OUTSIDE
the kill switch, idempotent) sets the ones already in aside —
`status='disqualified'`, `suppressed_reason='junk'`, the plain sentence,
their grade rows' nurture stamps resolved. Both the read and the sweep
need BOTH halves: junk by shape AND nothing real behind it (no NPI, no
listing on the row, no grade run of its that matched a listing) — a real
practice that mistyped its state keeps its seat. The grader nurture skips
any prospect set aside (disqualified / suppressed / not interested); the
funnel's "discovered" and the chain grouping leave junk out.
(2)+(3) "NOBODY TO CALL" WITH A THOUSAND PRACTICES IN THE ENGINE, and a
cold caller whose "Fill my queue" found nothing. NO VERDICT WITHOUT AN
ANSWER (`lib/services/prospect-listing-check.ts`): 35 of the quality
score's 100 points are a matched Google listing and the floor (70) cannot
be reached without them, so a verification that ran with no answer from
Google (budget spent, no key, an outage) used to write a verdict —
`verified_at`, a score in the thirties, band `parked`, the 30-day clock —
for a practice nobody had looked at. A listing signal is SETTLED only as
`matched` / `no_match` / `not_found`; for an unsettled row `verifyProspect`
now writes NOTHING when the lookup cannot run or fails (reasons
`places_budget` / `places_not_configured` / `places_unavailable`; a
settled row still refreshes its free signals), the enrich pass puts the
row back and stops asking for the tick, the sweep's first bucket takes
every row still owed its first look whatever `verified_at` says (so the
rows the old behaviour parked are re-checked as lookups free up, oldest
first) and skips that bucket outright on a tick with no lookups.
THE RETRY HOLD (same file): a request that was MADE and failed leaves the
attempt on the listing signal (`unchecked`, the reason, the time — a
marker, never a verdict) and every cron bucket, and the enrich batch,
leave that row alone for `LISTING_RETRY_HOURS` (24) — without it one
practice Google cannot answer about would sit first in its queue, fail
every tick, stop the tick asking, and jam everything behind it while
spending a lookup each half hour. The hold compares ISO text, never a
cast; a person's "Verify now" is not held.
CALL MODE'S FOURTH BUCKET: after hand-raisers, due follow-ups and the
phone-first rows, `getCallQueue` serves the VERIFIED POOL — the cold
callers' own predicate (`callerPoolWhere`), best first — because the first
three could all be empty with a thousand verified practices on file (an
emailed practice never entered phone-first). EVERY EMPTY DIAL SURFACE
SAYS WHY (`lib/prospect-readiness.ts` the words,
`lib/services/prospect-readiness.ts` the counting, `ready` counted with
the pool predicate itself): Call Mode, the callers page and the caller's
own page read where the practices are (not looked up · waiting on their
Google check · under the bar · parked · held) and the FIRST cause in the
order it blocks — the engine switched off, no key, the month's lookups
spent, still working, only-under-the-bar — with a door to Settings when
Settings is the lever. A cold caller is told how many practices in their
states are still being checked and never the owner's budget, switch or
bar. Not changed: the quality floor (owner ruling, P-04). Tests:
prospecting/grader-junk, grader-junk-sql, grader-junk-sweep, readiness,
readiness-sql, readiness-service, the new matrices in verify / enrich /
hygiene-sql / quality-floor, marketing-engine/grade-action and the new
cases in practice-grader-service and grader-nurture.

RESTING PRACTICES REACH A COLD CALLER (2026-12-21, the follow-up; no
migration). After the fix above shipped, the callers page read "6 waiting
on their Google check · 10 under the bar" over an engine the owner counts
at well over a thousand Arkansas practices, and a caller working AR still
filled nothing. The counts and the pool read only the four assignable
statuses — so a practice RESTING (P-03: nobody touched it in 90 days, the
state of most of a territory swept months ago and never reached) was in
neither, and neither was anything set aside or held back. Two changes:
(1) THE POOL TAKES RESTING PRACTICES — `CALLER_POOL_STATUSES` (the
assignable four + `dormant`) is what `callerPoolWhere` reads, through
`callerServableWhere(now, { statuses })` (every other reader keeps the
plain servable list), and `claimProspectForCaller` wakes the row in the
same statement (`wakeSetSql()`: back to `dormant_from_status`, the origin
cleared, the resting sentence stripped) — a caller picking it up IS
somebody working it, and a held row is never resting. Call Mode's
verified bucket reads the same predicate, and logging an outcome already
wakes (`logCallOutcome`). The quality floor is unchanged. (2) EVERY
PRACTICE IS SOMEWHERE — the readiness stages read the pool statuses
(resting included), plus `onHold` (at or over the bar, unheld, and NOT in
the pool: the owner's follow-up or hand-raiser, a release's cool-off, no
number — counted with the pool predicate negated, so ready + on hold add
up) and `setAside` (disqualified · suppressed · not interested). A score
with no band on file now counts under the bar (`<> 'parked'` alone read
NULL there). The production answer is a counts-only read-check,
`prospect-pipeline-shape` (lib/read-checks.ts; per status + the resting
origin or set-aside code, with Arkansas broken out). Verified on a
throwaway Postgres (a resting AR practice claimed, woken and served in
the caller's queue; one under the bar left resting; the four counts).
Tests: caller-claim-sql (the wake in the claim), caller-assignment and
quality-floor (the pool's one status list), readiness / readiness-sql /
readiness-service (the new stages), guards/read-check-catalog.
Schema `lib/db/schema/prospecting.ts` is platform-global, NO organizationId by
design; ships behind kill switch + dry-run + auto-enroll-off; say
"prospect", never "lead"),
service library (`/platform/service-library`), platform blog, developer,
settings.

**Patient tenant**: the clinic-branded portal (`app/(portal)/patient/*`) —
next-visit card + per-visit detail pages (`appointments/[id]`: action hub,
clinic's per-type prep copy, pending-forms task, directions), reschedule/
cancel w/ notice windows, waitlist self-enroll ("notify me if something opens
sooner" → the staff fast-pass list), booking, forms, billing (PMS balance +
online balance payments via Connect + patient-started payment plans + open-
plan status + membership upsell), in-portal post-visit 0–10 survey (same NPS
rows/escalation as the email engine), records, messages (unread badge in the
chrome), family access + link requests via the message thread, magic-link
sign-in, per-clinic feature toggles (incl. waitlist + referrals) + preview.
Portal color tokens live in `components/patient-portal/ui.tsx` (PORTAL_*).
**THE FRONT DOOR IS A SETTING (2026-10-01):** `portal_settings.login`
(`destination: 'dreamcrm' | 'external'` + `externalUrl`) — a clinic that
keeps its PMS vendor's portal (Modento, Weave, NexHealth…) points every
public-site "Patient login", the share-card portal QR AND the
`/site/[slug]/portal` door at it (Settings → Patient portal → Sign-in).
One read path: `clinicPortalSignInUrl(slug, profile.portalSettings)` via
`externalPortalUrl` in lib/types/portal.ts; 'external' never resolves
without a valid http(s) URL (the dead-link law), and the save action
refuses rather than silently falling back.

**Public clinic sites** (`app/site/[slug]/`): Tend-style template — home,
services (+AI-customized detail pages), new-patients (first-visit guide),
insurance, payment-financing, dental-plans, about/team/blog/careers/faq,
privacy/accessibility, booking w/ slot picker, intake (+packets), shop,
review landing `/r/[token]`. Brand-derived palette
(`lib/clinic-site-theme.ts`, WCAG-checked) + signature decor
(`components/clinic-site/decor.tsx`), JSON-LD suite, per-clinic
sitemap/robots/OG.


---

## Key subsystem reference

- **Stripe (platform billing)**: `lib/stripe-config.ts` — ONE purchasable
  plan since 2026-07-19: **Premium at $200/mo "founding practice rate"**
  (list $500 shown struck through; $2,000 annual = 2 months free). The
  2026-07-02 $150/$250/$500 reprice was never executed Stripe-side, so the
  display now tells the truth; Basic $150 / Pro $250 remain in PLANS as
  legacy-lookup rows only (legacy tiers + managed provisioning, never
  self-serve). + Stripe Tax (automatic_tax on every platform checkout + plan
  swap; activate Tax + registrations in the Stripe dashboard) + the social
  add-on
  prices (Pro $30/mo · Premium $20/mo, live). Webhook
  `/api/webhooks/stripe` (idempotency ledger `stripe_webhook_event`) syncs
  `clinic_profile` plan/subscription state + accrues partner commissions.
  Managed provisioning: platform adds a clinic w/ reserved plan + custom coupon
  or comped; owner accepts invite → `/billing/activate`.
- **Trial (rewritten 2026-11-23 — owner ruling: 14 days, card required to
  sign up).** `lib/trial.ts` resolves three kinds of clinic. (1) A signup that
  has NOT added its card: `subscription_status = 'awaiting_card'`, no end
  date, `expired` + `needsCard` — the wall becomes the last signup step and
  every engine treats the clinic as closed. (2) A trial WITH the card on file:
  Stripe Checkout was given `trial_period_days` (only for an awaiting-card
  clinic — `trialDaysAtCheckout`), so we hold a subscription id and Stripe
  says `trialing`; **Stripe owns that clock** and the clinic is never walled
  on ours, `trial_ends_at` mirroring Stripe's `trial_end` for display. The
  backstop for a webhook that never arrives is `reconcileOverdueTrials`
  (re-reads overdue trials from Stripe, in the `trial-reminders` cron). (3)
  The NO-card trial every clinic used to start on and a hand-provisioned one
  still does (our clock; locks on expiry). `TrialBanner`/`TrialEndedWall` in
  dashboard-shell branch on the kind; reminder emails via the
  `trial-reminders` cron, recorded on `clinic_profile.trialRemindersSent`
  (a no-card trial is asked for a card at 3 days / 1 day / ended; a
  card-on-file trial is told its charge date a week out and the day before;
  the welcome goes out once, from the Stripe webhook, when the card goes on
  file). **TRIAL EXPIRY KILLS EVERYTHING
  (owner ruling, 2026-08-10)**: `lib/services/billing-state.ts`
  (`listShutDownOrgIds`/`isClinicShutDown`, fail-open) — an expired
  unconverted clinic's crons all skip it (reminders, review auto-send,
  retention, campaigns stay parked, scheduled messages, proposal
  generators, daily digest, pms-sync), its public site shows coming-soon
  (even to editors), and its patient portal shows a calm phone-first
  notice with no billing words. Nothing is deleted; paying revives all.
- **Referral partners**: `lib/services/referrals.ts` (+ `referral-payouts.ts`,
  Stripe Express, $25 floor). Commission accrues per paid invoice
  (unique on `stripe_invoice_id`). Platform manages at `/partners`; partners
  see `/partner`.
- **PMS (`lib/services/pms/`, two providers behind one abstraction)**:
  sync engine (entity map, delta sync, write-back queue + retry, health
  monitor), CommLog mirroring from 6+ send sites, recall sync, cron.
  Clinic-tz wall-clock conversion in `pms/datetime.ts`. **NexHealth
  Synchronizer is the LIVE universal door** (see the stack entry for the
  full picture: v3-header writes, api-meter budget, cadence gate,
  off-by-default write-back, real-slots booking, sandbox-bound demo).
  **Open Dental direct** remains built + blocked: schedule-driven
  availability + real-office Customer Keys await OD vendor-portal approval.
- **Zernio (GBP + social)**: `lib/zernio.ts` + services (`zernio.ts`,
  `google-reviews.ts`, `facebook-reviews.ts`, `gbp-sync.ts`, `gbp-metrics.ts`,
  `social-posts.ts`, `social-comments.ts`, `social-metrics.ts`,
  `social-billing.ts`). Per-plan social caps (basic 0 · pro 1→3 · premium 2→5
  w/ add-on); GBP free/uncapped. All demo-safe (isDemo never networks) +
  best-effort (never throw to the UI).
- **Email identity**: Tier 1 `"Clinic Name" <slug@dreamcreatestudio.com>` w/
  deliverable Reply-To; Tier 2 sends as the clinic's connected Gmail with
  Tier-1 fallback. Automated patient-email copy is clinic-editable
  (`lib/services/email-automations.ts`, 10 keys, deviations in
  `clinic_profile.email_automations`).
- **AI surfaces**: website copy rewrite (tier allowance via `ai_usage_counter`),
  service customization, welcome-interview site generation, message draft
  replies, intake summaries + insurance OCR + Spanish translation, blog drafts,
  mailbox triage. All metered per org/month; all review-before-save.
- **The voice (Transformation Phase 2)**: `lib/services/proposals.ts` (the
  proposal primitive — idempotent `sourceKey` filing, atomic approve-claim,
  per-capability executors, reopen-on-failure, expire-on-stale; approved
  executions ledger ONCE under the proposal's capability — sendCampaign gets
  the approver's id so campaign_send stays silent) ·
  `proposal-generators.ts` (4 generators + invalidation sweep, hourly cron;
  AI types skip when unconfigured — never a template aimed at a person) ·
  `standup.ts` (the Narrator: prior clinic-week window, plural-noun counts,
  stories, only-you list; Monday email idempotent via
  `clinic_profile.standup_last_sent_at`) · `demo-voice.ts` (seeder). UI:
  Approval Inbox + Standup card at the top of the clinic Overview
  (`app/(default)/dashboard/approval-inbox.tsx`, `standup-card.tsx`,
  `actions.ts`). REDESIGNED 2026-08-13/14 (owner directive "staff LOOK at
  the work, not read about it"): every card renders its ARTIFACT — the
  social post in the platform's own chrome (+ a staff photo-attach
  control), the email as an email w/ the real Book-a-time button, the
  review reply nested under the review as Google will show it, the plan
  as a mini feed, the GBP fix as before→after
  (`proposal-artifacts.tsx`) — and the group presents as the SIGN-HERE
  STACK: one card front-and-center (soonest-to-expire first), a queue
  rail of capability chips w/ expiry-tone dots, skip/jump/see-all;
  undecided cards stay MOUNTED (hidden, settings-tabs law) so
  in-progress edits survive skipping away and back.
- **Search**: ⌘K palette (`lib/services/global-search.ts`) — searches patients/
  visits/leads/threads/campaigns/applicants/products/reviews/saved views/pages
  and ACTS (add follow-up, tag patient, quick-create).
- **Crons — 23 routes, all `Authorization: Bearer $CRON_SECRET`:**
  `pms-sync` (hourly; NexHealth orgs self-gate to a ~2h cadence, pending
  write-ops override the gate) · `send-reminders` (30m, incl. forms reminders) ·
  `send-scheduled-campaigns` (15m, also flushes scheduled messages) ·
  `auto-send-reviews` (hourly) · `customize-services` (hourly) ·
  `sync-google-reviews` (hourly, Google + Facebook) · `sync-gbp` (hourly) ·
  `retention-automations` (daily) · `followup-rules` (hourly — since 2026-10-26 also resurfaces expired snoozes, `resurfaceSnoozedThreads`) · `daily-digest`
  (daily — also the weekly standup on clinic-local Mondays, the platform's
  hunt digest, and since S8 the activation stamps' reconcile) · `trial-reminders` (6h; per-milestone idempotent) · `prospect-discovery` (6h) ·
  `prospect-enrich` (30m) · `prospect-outreach` (30m) · `domain-renewals` (daily) ·
  `generate-proposals` (hourly — the Phase-2 proposal generators + staleness
  sweep; the weekly standup email rides `daily-digest` on clinic-local
  Mondays) · `guardian` (daily 14:00 UTC — Phase 4's watch over every
  clinic's engine; reports the practices that need a human, once per
  new/changed problem and then weekly, to whoever the AUDIENCE LOCK says) ·
  `learn-defaults` (WEEKLY Mon 15:00 UTC — the shared brain's one learning
  pass over the whole platform; weekly because send-time behaviour moves on
  the scale of seasons and a faster cadence only chases noise) ·
  `sms-registration` (6h — advances every clinic's A2P registration state
  machine) · `grader-nurture` (daily — marketing-engine Part 9 C①: the
  day-3 one-fix nudge + day-14 re-grade invite to grader leads,
  suppression-honoring, stamped) · `custom-domains` (15m, 2026-11-03 —
  `sweepPendingCustomDomains`: the cert-attach + DNS nudge for every
  pending custom domain, which until then ran only while someone had the
  Domain page open; a domain still pending after 24h alerts the platform
  once)
  — 21 EventBridge rules
  managed by `scripts/setup-cron-schedules.sh`, which the **deploy re-runs on
  every merge** (idempotent self-heal — a new cron route can't ship un-fired,
  the drift that once left prospecting + 4 other jobs silently dead); the
  `tests/cron-schedule-parity.test.ts` guard fails CI if a route has no JOBS
  entry. + 2 pre-existing out-of-band rules (`publish-scheduled-posts`,
  `gmail-watch-renew`).


---

## Deployment & operations

- **Prod**: App Runner service `dreamcrm` (us-east-1) serving ECR `:latest`;
  VPC connector → private RDS + NAT egress; health check `/api/health`.
- **Deploy = merge to `main`**: GitHub Actions (`deploy.yml`, OIDC role
  `DreamCRMGitHubActionsDeploy`) → CodeBuild `dreamcrm-image-build` (buildx +
  registry cache tag `:buildcache`) → ECR → `start-deployment`. ~4-5 min
  end-to-end; watch the Actions tab. `NEXT_PUBLIC_*` bake at build time.
- **Migrations auto-apply on boot** (`scripts/db-migrate.mjs` → POST
  `/api/admin/migrate`; failure keeps the previous version serving). Latest
  migration: **0180** (INSURANCE DISCOVERY, 2026-10-08 —
  `insurance_discovery`, one row per no-card search: the ask as jsonb
  (names, DOB, state, ZIP, `hasSsn` — never the SSN), the candidate cards,
  status + Stedi's id for a pending search, org cascade, patient set-null,
  an (organization_id, created_at) index for the allowance count; a new
  empty table pinned by `tests/migrations/insurance-discovery.test.ts`).
  Before it: **0179** (THE FULL BREAKDOWN, 2026-10-08 —
  `insurance_verification.billed_checks` integer NOT NULL DEFAULT 1, the
  payer checks a row cost; the monthly allowance sums it; pinned by
  `tests/migrations/full-breakdown.test.ts`). Before it: **0178** (THE VERIFICATION SHEET, 2026-10-08 —
  `insurance_verification.raw_response` jsonb, the payer's 271 as
  received, nullable, never selected into a view; and `clinic_payer_note`,
  THE PAYER NOTEBOOK, one row per clinic per payer on a unique
  (organization_id, payer_key), a new empty table; pinned by
  `tests/migrations/verification-sheet.test.ts`). Before it: **0177** (undoes 0176's fabricated closes for clinics created
  between 0172's merge (2026-10-05T18:50Z) and 0176's date cutoff — those
  clinics were born with every switch null by design; a data migration's
  boundary comes from the record, never a calendar date; pinned by
  `tests/migrations/doors-closed-window-fix.test.ts`). Before it:
  **0176** (the `doors_closed` BACKFILL for grandfathered
  clinics — 0172 set their five day-to-day modules ON, so a null column
  today can only be a human close; clinics created after the switches
  are deliberately not touched; a custom SQL migration pinned by
  `tests/migrations/doors-closed-backfill.test.ts`; phase-audit round 3).
  Before it: **0175** (`clinic_profile.doors_closed` jsonb — THE DOORS A
  PERSON CLOSED: `{ my_day?: iso, … }`, written by "Turn off", cleared by
  "Turn on"; the machine's openers (`openDoorsAtA1`, `openDoorsAtSiteLive`)
  skip every key in it, so a repeat of the opening event — a PMS sync, the
  daily reconcile, a site put back live — never reopens a door a clinic
  shut; phase-audit round 2 of the activation program). Before it:
  **0174** (`appt_reminder_org_sent_idx` — an
  `(organization_id, sent_at)` index on `appointment_reminder_log`; the
  activation reconcile's A2 read scanned the table per clinic without one
  — phase-audit round 1 of the activation program). Before it: **0173**
  (`pms_connect_request` — docs/ACTIVATION.md S4, the
  self-serve PMS connect request: one row per clinic, the platform's
  status as its answer, a new empty table). Before it: **0172** (THE
  FEATURE SWITCHES, docs/ACTIVATION.md S3 — seven
  nullable `clinic_profile.*_enabled_at` columns: my_day, followups,
  leads, intake_forms, growth, payments, shop; every existing clinic
  grandfathered ON for the five day-to-day modules, Payments + Shop only
  where the payments bundle's signal already showed them; new clinics
  start null and meet the doors). Before it: **0171**
  (`clinic_profile.activation` jsonb — THE FIRST WEEK's
  activation stamps, `{ a1: iso, … }`, each key written ONCE through
  `stampActivation`'s guarded jsonb merge; S2 stamps A1 from the day-one
  kick, the cockpit prefers a stamp over its derived read). Before it:
  **0170** (clears `insurance_enabled_at` for EVERY clinic —
  the owner's same-day ruling that nobody was using the tool and every
  practice submits the setup once; a custom SQL migration, so
  `tests/migrations/insurance-switch-reset.test.ts` pins it). Before it:
  **0169** (`clinic_profile.insurance_enabled_at` — the insurance
  tool's self-serve ON switch, nullable; its backfill of clinics with a
  check on file was reversed by 0170; the demo is stamped by its resync).
  Before it: **0168** (`campaign_events` — two PARTIAL indexes on
  `type = 'sent'`, `(patient_id, occurred_at)` + `(recipient_email,
  occurred_at)`: the frequency cap's per-person read, which every prior index
  left campaign_id-leading; both arms because the cap's predicate is an OR).
  Before it: **0167** (`patient.insurance_detail` jsonb — the remembered
  card, nullable, no index; trusted only while its memberId matches the
  flat policy number). Before it: **0166** (`insurance_verification` — the
  eligibility-check history table, org-scoped, patient set-null, error rows
  stored). Before it: 0160–0165 (notification dedupe/email stamps and the connect refund
  ledger — see docs/HISTORY.md). Before those: **0159** (marketing-engine Part 10.8 M1·1: `marketing_event` +
  `event_capture` — the conference headshot kit, platform-global; the
  release timestamp is NOT NULL by law). Before it: **0158**
  (marketing-engine Part 9 C①: `practice_grade.
  nurture_report_at` + `nurture_regrade_at` — the grader-nurture touch
  stamps, "resolved: sent or deliberately skipped"). Before it: **0157**
  (marketing-engine slice 3: `marketing_spend` — the
  dials cockpit's owner-entered monthly spend per channel, unique on
  (month, channel), platform-global). Before it: **0156** (marketing-engine
  slice 2: `practice_grade` — the
  public grader's token-uniqued run/report table, platform-global). Before
  it: **0155** (marketing-engine slice 1b: `marketing_pageview.
  campaign` — the normalized utm_campaign key, '' = none — plus `sessions`,
  and the unique index widened to (day, path, channel, campaign)). Before
  it: **0154** (the acquisition sensor layer, docs/marketing-engine.md
  slice 1: `marketing_pageview` — the www twin of site_pageview with a
  channel dimension, platform-global by design — plus
  `clinic_profile.signup_attribution` jsonb (first-touch stamp, written once
  at org creation) and `clinic_profile.hide_powered_by` (the site-credit off
  switch, Website → Design)). Before it: **0153** (`notification_prefs.
  email_mode` — honest email modes for the notification tray). Before those:
  **0152** (`clinic_profile.dream_team_cycle_at` — the Dream
  Team's heartbeat, "Cycles": stamped at the end of every hourly generator
  pass for that clinic whether or not it produced anything, read only by
  the status band; nothing branches on it). Before it: **0151** (the `goal`
  table — the practice's durable objective in its own words; it queues
  nothing and FLAVORS every generator's prompt). Before those: **0148**
  (`pms_api_usage` — the NexHealth call-budget ledger:
  one row per org per UTC day, unique index, read by
  `lib/services/pms/api-meter.ts`). Before it: **0147**
  (`clinic_profile.site_live_at` — the GO-LIVE LEVER: a clinic's public
  site serves only after one deliberate act; the migration grandfathers
  every EXISTING clinic to live, since they were serving traffic before
  the lever existed). **0146** (`clinic_profile.gbp_listing` jsonb — the LISTING
  TRUTH snapshot: what the clinic's Google Business listing itself says
  (websiteUri/placeId/reviewUrl/mapsUri/isVerified/title/fetchedAt),
  stamped by every GBP sync, read by the `gbp_website_fix` mismatch
  detector via `parseGbpListingSnapshot`). **0145** (`provider_message_id` + lookup indexes on
  `appointment_reminder_log` and `campaign_events` — the SMS delivery-receipt
  correlation key, stamped at send time, read by lib/services/sms-dlr.ts).
  Before it: **0144** (`clinic_sms_config` renamed provider-neutral —
  sms_phone_number / provider_phone_number_id / brand_registration_id /
  campaign_registration_id, nothing had ever read the twilio_* names — plus
  the brand-identity fields: ein, entity_type, brand_contact_name/_email.
  0143 made `campaign_events.recipient_email` NULLABLE + added
  recipient_phone: a text to a phone-only patient has no address to record,
  and the frequency cap now keys on the PATIENT, `patientId ?? email` —
  one person reachable two ways counts once. 0142 (`clinic_profile.guardian_clinic_state` +
  `guardian_clinic_alerted_at` — the CLINIC audience's own alert memory, so
  "who heard this alarm" is a lookup rather than an inference from today's
  signals; the two cadences are independent and a note to the practice no
  longer moves the owner's clock. 0141 was `clinic_profile.guardian_first_seen_at` +
  `guardian_clear_since` — the Guardian's chronicity and its stand-down DWELL
  clock: "blocked since June 2" instead of "I flagged it 7 days ago", and a
  recovery that has to HOLD for `STAND_DOWN_DWELL_DAYS` before it is
  announced, so a practice sitting on the stall threshold can't alert and
  stand down on alternating days. 0140 was `platform_config` — Dream Create's own platform-global
  switches, one row id 'default'. It carries THREE top-level keys today —
  `guardianAudience` (the audience lock), `sharedBrain` (the learned send
  hour) and `guardian` (the watcher's own heartbeat) — and every writer goes
  through `writePlatformConfig`, which merges shallowly and passes its own
  key WHOLE. A read-modify-write or a full-row replace here silently drops
  another subsystem's key). 0139 was `clinic_profile.guardian_state` +
  `guardian_alerted_at`, the Guardian's alert memory; 0138 was
  `proposal.original_body`, the autonomy ladder). Workflow:
  `pnpm db:generate`, commit, merge.
- **Demo auto-resync on boot** (`scripts/resync-demo.mjs` → `createDemoClinic()`
  self-heal; idempotent; scoped to the isDemo org).
- **Secrets**: Secrets Manager `dreamcrm/app-secrets` → App Runner runtime
  secrets; driver switches are plain env vars. Secret changes need a redeploy.
- **DNS**: name.com. `www` canonical; `app.` + apex redirect; `*` wildcard CNAME
  → App Runner (+ ACM validation records). Custom clinic domains: NEW ones are
  CloudFront distribution tenants (multi-tenant dist `E176U1KOAVOGGO`,
  connection group endpoint `d33npqpgmkgof7.cloudfront.net`, zero-touch managed
  certs; `CUSTOM_DOMAIN_DRIVER=cloudfront`) — no cap, ~$0.10/domain/mo at
  scale; legacy App Runner associations (5-per-service hard cap) keep working
  via the driver stamped on their status (runbook `docs/custom-domains.md`).
  ECS compute move planned behind CloudFront (App Runner closes to new
  customers Apr 2026).
- **Monitoring**: CloudWatch alarms (RDS + App Runner) → SNS `dreamcrm-alerts`;
  30-day log retention.
- **AWS facts**: account `952078552817`; RDS `dreamcrm-db` (t4g.micro,
  encrypted, PI on, deletion protection); S3 `dreamcrm-uploads-prod` +
  `dreamcrm-codebuild-952078552817`; EventBridge connection `dreamcrm-cron` +
  role `DreamCRMEventBridgeCron`; VPC `vpc-066acff3800b34067`. App Runner is
  closing to new customers (Apr 2026) — existing workloads keep running; plan
  an eventual ECS move.
- The domain moved into OUR name.com account 2026-07-23 (the long-awaited
  Replit transfer): apex now ANAMEs straight to App Runner (middleware 308s
  apex→www) — the Vercel/Replit redirect hop is fully retired.
- **Interim caveat for PR reviewers — Vercel previews cannot reach the
  database.** RDS is VPC-only and Vercel's build/runtime network isn't in the
  VPC, so every database-backed page 500s on every PR preview. This is
  pre-existing on `main`, not something a given PR introduced: before calling
  a 500 on a preview a regression, load the same path on the preview
  deployment of `main` and compare. Production is unaffected (App Runner runs
  inside the VPC). This constraint is temporary — the decision on whether to
  accept it, provision a preview-reachable database, or open network access
  is tracked and pending in DREAM-238; delete this bullet once that lands.


---

## Open items (priority order)

-3. **THE FIRST WEEK / ACTIVATION PROGRAM (2026-10-05, owner directive —
   BUILDING NOW).** Read `docs/ACTIVATION.md` FIRST before touching any
   module's first-run, empty state, catalog card, the sidebar, the digest,
   or the platform's clinics surfaces. The insurance intro + switch
   (0169/0170) is THE pattern. Build order S1 the platform cockpit
   (`/platform/first-week`, SHIPPED) → S2 the day-one kick (SHIPPED:
   `lib/services/day-one-kick.ts` — a PMS import, a CSV import or a
   Google connect runs that clinic's generators NOW through
   `runOrgGeneratorPass`, the per-org pass extracted from the hourly
   driver; clinics only, 15-min heartbeat cooldown, never throws; stamps
   A1 in `clinic_profile.activation`, 0171) → S3 the generalised
   switch + the "Add" sidebar (SHIPPED: migration 0172, one
   `*_enabled_at` column per feature; pure registry `lib/feature-switches.ts`
   + service `lib/services/feature-switches.ts` (per-request `cache`,
   FAIL-OPEN read, `coalesce` door-opening); `lib/services/tenant-nav.ts`
   is THE ONE resolver of the sidebar's list and ⌘K reads it too; a
   switched module is gated by its switch ALONE (beats the Stripe-derived
   bundle gate); `FeatureGate` in each module's `layout.tsx` renders the
   generic intro off / the page + a root-path "Turn off" line on; A1
   opens My Day + Follow-ups, the go-live lever opens Inquiries; Dream
   Team is day-one — the day-one SIX. THE DOORS REMEMBER A CLOSE (audit
   round 2, migration 0175 `doors_closed`): `disableFeature` records the
   key, `enableFeature` clears it, and the MACHINE's openers skip it — so
   they are called on every occurrence (every eligible kick, the daily
   reconcile's A1, every go-live pull) and a door a clinic shut stays
   shut; `openDoors`' coalesce alone could not tell a closed door from a
   never-opened one. The clear of that memory goes in as ONE Postgres
   array literal — a JS array in a drizzle sql template renders as
   `($1, $2)::text[]`, which Postgres rejects, and round 3's critical was
   exactly that: every "Turn on" failing; `tests/feature-switches/
   doors-closed-sql.test.ts` renders the statements through the real
   dialect. And OFF UNTIL CHOSEN for intake is ONE gate,
   `patientFacingIntakeOpen` in lib/services/forms.ts, that every
   patient-facing intake surface asks — the booking confirmation, the
   site booking action, the forms-reminder cron, the portal task and its
   form-by-id view, the public intake and packet pages, the staff send —
   and the public site's "New patient forms" links hide with the door
   (`intakeDoorOpen(profile)`, the dead-link law). The daily reconcile
   also opens the A1 doors it still OWES: any clinic with A1 on file whose
   A1 doors are null and not closed. The program's phase audit CLOSED
   2026-10-07 — three discovery rounds at the hard cap, the retrospective,
   the self-sweep and two verification rounds, closed on the Phase-4
   criterion (zero in-phase gaps three rounds running, the rest confined
   to the correction layer); certificate, the four-cause retrospective,
   three standing self-sweep additions and the final lesson ("sweep a
   named class by grepping its vocabulary, not by walking the files a fix
   touched") in docs/AUDITS.md. Every STAFF-facing intake reader consults
   the switch too — the Overview chair glyph and tile, the patients and
   agenda intake chips, the drawer's intake block, the record's send doors
   — and the digest's follow-ups and leads lines follow their doors) → S4 the integrations hub's doors
   (SHIPPED 2026-10-06: the catalog's texting card is `live` → "Set up
   texting"; the PMS bridge is `live`/`connectKind: 'pms'` with the four
   roadmap tiles folded under it; `/integrations/pms` is the intro + ONE
   connect-request form (pure `lib/pms-connect.ts`, service
   `lib/services/pms-connect.ts`, migration 0173) whose submit posts into
   the clinic's SUPPORT THREAD — the platform's existing alert — and reads
   as "pending on us" in the cockpit; the resolver's new `pending` state
   carries each door's own words while it waits; "coming soon" is gone
   from the dashboard and `tests/activation/no-coming-soon.test.ts` holds
   it at zero) → S5 intake / growth / payments intros (SHIPPED
   2026-10-06: `FeatureGate` has an `intro` slot and the three layouts
   hand it the module's OWN door — `IntroShell` + `TurnOnButton` from
   `components/feature-switch/feature-intro.tsx`; Intake picks what to
   collect from the standard template (`pickIntakeSections`) and
   `turnOnIntakeFormsAction` builds the first form + flips the switch;
   Growth shows the facts the first win needs with a door each and the
   live due-and-reachable count; Payments sits over Stripe Connect, whose
   OAuth flow now returns to the door that sent it via `?back=` /
   `resolveConnectBack`; `IntegrationDef.know` lines on the Google /
   Gmail / Stripe cards) → S6 every empty state's door (SHIPPED
   2026-10-06: 50 `<EmptyState>` cards gained an `action` — the feature's
   own first action or the door to the feature that fills the room, and
   Clear-filters on every filter-made emptiness; eleven stand without one
   for a named reason (all-clear, pane placeholder, composer-adjacent,
   fills-from-outside, a dead defensive branch) and
   `tests/activation/empty-state-doors.test.ts` holds the tree there with
   the TypeScript parser, registered in the review gate) → S7 the day-two
   digest (SHIPPED 2026-10-06: pure `lib/morning-after.ts` adds WHAT
   HAPPENED (the ledger's night in the standup's nouns, now in the pure
   `lib/standup-nouns.ts`, plus engine failures), ONE THING (a card on a
   human via `listOpenProposalsOnYou` → a broken readiness fact → the next
   activation door from `ACTIVATION_DOORS` inside 30 days) and WHAT IT
   WAITS ON (`listPendingOnUs`, shared with the cockpit) to the morning
   digest; inside the first 7 days the digest sends even when every list
   is empty; the button lands on the one thing's door when My Day has
   nothing; the cockpit flags a clinic whose digest is still off on day 1)
   → S8 activation stamped + measured (SHIPPED 2026-10-07: ONE stamping
   mechanism, `reconcileActivation` — the rails' own first-times written
   once through the stamp guard, at the day-one kick and daily on the
   digest tick (`reconcileActivationStamps`, sweep job
   `activation-reconcile`); pure `lib/activation-metrics.ts` +
   `getActivationMetrics` (90-day cohort, demo excluded, unreadable ≠
   zero); `ActivationCard` on the platform Overview — time to A1 median,
   the 48h share, no-data past day 3, the five events — and the cockpit's
   median time to data). ALL EIGHT SLICES SHIPPED. Adds no capability;
   adds the DOORS.

-2. **THE DREAM TEAM / AI OPERATIONS PROGRAM (2026-08-23, owner directive —
   BUILDING NOW, in its own lane through the feature freeze).** Read
   `docs/ai-operations.md` FIRST before touching /dream-team, the proposal
   spine, the autonomy ladder, goals, or Sandman: it carries the vision in
   the owner's words ("gain new patients, in the services you want more
   patients in, and effortlessly organize, market, track, follow up, and
   maintain relationships with them"), the naming lexicon (Dream Team ·
   Cycles · Sandman · Goals in-product, Dreams in marketing), the Paperclip
   build-vs-borrow decision record, the three-lane matrix incl. the owner's
   DAY-0 DEEP SLEEP ruling ("dental staff won't keep up with social posts —
   that's exactly where human-out-of-the-loop works"), and the running build
   log D1–D9. Shipped: the page + summons strip · the roster · the veto
   runway + day-0 auto lanes · Sandman · goals (0151) · the design passes ·
   Cycles (0152) · Sandman's request registry. The program's phase audit
   runs at the END of the arc, not per slice.

-1. **THE RELEASE PROGRAM (2026-08-16, owner directive — THE CURRENT
   PROGRAM OF RECORD).** "We have every feature we plan to offer currently,
   so now we can start polishing, refining, and getting the app to the full
   release point where I can pivot to marketing instead of building." Read
   `docs/RELEASE.md` FIRST in any new session: phases R0 (scope lock +
   severity bars) → R1 (the eight audit sweeps: tenant/auth, money,
   journeys, resilience, performance, copy, accessibility, compliance) →
   R2 (burn-down) → R3 (hardening: Playwright E2E suite, error
   aggregation, the RDS restore drill, load sanity) → R4 (dress rehearsal
   + beta cohort) → R5 (RC + go/no-go + launch watch). Feature freeze: new
   ideas go to `docs/POST-1.0.md`, not the release. Everything below this line
   is either absorbed into that program or explicitly deferred by it.
0. **THE TRANSFORMATION (2026-07-27, full owner approval): "the employee,
   not the tool."** Read DESIGN.md → "The North Star" FIRST. Build order:
   Phase 1 the spine (journey-stage resolver + Action Ledger + autonomy
   schema — SHIPPED 2026-07-27; phase-audit CLOSED same day under an
   owner-approved amended gate after the spend limit killed round 5's
   skeptic chamber — certificate + the amended-gate note in docs/AUDITS.md;
   future phases should use a cheaper audit shape: fewer lenses, one verify
   pass, 2–3 round cap), Phase 2 the voice — **SHIPPED 2026-07-27; audit
   CLOSED CLEAN 2026-07-28** (3 discovery rounds at the hard cap +
   retrospective + main-loop self-sweep + 6 verification rounds, the 6th
   returning ZERO findings across all four lenses; totals 58 defects
   fixed + 18 in-phase gaps shipped + 3 sweep seams; certificate, the
   "four products in a trench coat" retrospective, and the standing
   self-sweep class checklist all in docs/AUDITS.md — ship future
   executors one per slice) (migration 0137 `proposal` table; `lib/services/proposals.ts`
   file/list/approve/decline/expire + per-capability executors under the
   ledger-boundary law "an approved yes narrates ONCE, under the proposal's
   capability"; `proposal-generators.ts` four first types — review_reply
   (drafted via review-reply-ai.ts, THE single hardened-prompt home, so it
   spends the shared 'review_reply_draft' 200/mo allowance) /
   inquiry_response / social_post (AI-drafted, skip when AI off, metered
   flat via ai_usage 'proposal_draft') / outreach_campaign (quiet recall
   engine, code-owned copy, real audience + count) — hourly
   `generate-proposals` cron + invalidation sweep; the Approval Inbox +
   weekly standup card on the clinic Overview; `standup.ts` Narrator
   (prior clinic-week window via the new ledger `until` bound) + Monday
   standup email riding daily-digest; demo-voice seeder), Phase 3 the
   autonomy ladder live — **SHIPPED 2026-07-28; audit CLOSED CLEAN
   2026-07-29** (3 discovery rounds at the hard cap + retrospective +
   main-loop self-sweep + 5 verification rounds, the 5th returning ZERO
   findings across all four lenses; totals 2 criticals + 42 defects fixed +
   12 in-phase gaps shipped + 1 sweep seam; certificate and the "the fixes
   outproduced the phase" retrospective in docs/AUDITS.md. BOTH criticals
   were invisible to the suite because the DB is modelled in JavaScript — a
   FK-violating sentinel and an untyped jsonb bind parameter — so any new
   raw SQL or new write to a constrained column now needs a boundary test;
   `tests/journey/autonomy-sql.test.ts` renders the real statement through
   drizzle's own dialect) (migration
   0138 `proposal.original_body`; `lib/autonomy.ts` GRANTABLE_CAPABILITIES
   = the four proposal-backed types ONLY — the auto-by-default automations
   keep their own switches and nothing unregistered can be granted;
   `lib/services/autonomy.ts` setCapabilityTrust/listTrustGrants, every
   change NARRATED in the ledger (a no-op change narrates nothing);
   `autoExecuteProposal` = the machine saying yes to its own card through
   the SAME claim → staleness → execute → narrate-once flow as a human
   approve (autonomy inherits every guard the Phase-2 audit hardened),
   driven by `autoExecuteGrantedProposals` LAST in the hourly generator
   list; the honest autonomous voice ("handled on my own, as you asked" vs
   "you approved it") threaded through every executor + the demo hedge;
   `original_body` stashes the machine's draft the first time staff edit,
   so `countConsecutiveUneditedApprovals` can earn the card's "you've said
   yes to the last N without changing a word" SUGGESTION — the machine may
   suggest, never take; the card's never-pre-ticked "always do this for
   me" grants only AFTER a successful approve; the Overview's take-it-back
   strip survives an empty inbox; `countOpenProposals` EXCLUDES granted
   capabilities so the badge/digest/standup never claim work waits on a
   human that doesn't; demo resync resets the ladder to a KNOWN
   MIXED baseline — social_post handed over (dated before the seeded cards)
   so the demo shows the granted card, the take-back chip and the "what I
   handled on my own" tell (whose entry anchors to the seeded social post's
   own publish instant — `seedDemoSocialPosts` re-dates those rows on every
   resync (deploy/boot), which normally keeps it ~4 days old; if a demo org
   goes long enough without a resync to fall outside the tell's 7-day window
   the entry is skipped by design and the strip honestly reports a quiet
   week); everything else ask-first, so the review card
   still shows the earned-trust nudge and the never-pre-ticked consent box.
   `countOpenProposals` excludes demo orgs from the granted-subtraction for
   the same reason it excludes billing-walled ones: nothing will ever
   execute those cards. Plus three identity-anchored unedited approvals),
   Phase 4 the guardian + the shared brain — **SHIPPED 2026-07-31; audit
   CLOSED BY OWNER DECISION on a stated criterion, NOT on a zero-finding
   round** (3 discovery rounds at the hard cap + retrospective + self-sweep +
   a consolidation slice + 13 verification rounds; ~120 defects and 30
   in-phase gaps fixed; suite 5,629 → 6,007; migrations 0139/0140/0141).
   The counts went 9 → 6 → 4 → 1 → 7 → 4 and never reached zero, because
   each round's FIXES are new code the next round audits for the first time
   — round 12's defects were ALL in round 11's corrections, and round 16's
   were mostly coverage holes rather than wrong behaviour. Certificate, the
   full round-by-round history and the SIX NAMED OPEN ITEMS are in
   docs/AUDITS.md; the first of them (giving `recordEngineFailure` its other
   producers — reminders, campaigns, review sync, GBP sync, PMS sync) is the
   next slice. Slices: (1) the VERDICT — pure `lib/guardian.ts` (`assessEngine` over
   `EngineSignals`, five states ranked worst-first: silent > blocked >
   stalled > quiet > healthy; `needsAttention` keeps `quiet` off the list
   because crying wolf is how a guardian gets ignored; the stall is measured
   against the practice's OWN prior month, never against other clinics, with
   a `STALL_MIN_BASELINE` floor so a 2→1 month isn't an alarm) +
   `lib/services/guardian.ts` sweep (clinic orgs only, never demo — the demo
   is excluded from every cron so it would report permanently silent and
   train the owner to ignore the list; best-effort per clinic) + the
   Overview panel, built as a REPORT not a console. The ledger grew a
   FAILURE vocabulary (`recordEngineFailure`, `detail.failure`) so "tried and
   couldn't" is a real entry and `isWorkEntry` excludes it — a broken clinic
   must not look busy. (2) the ALERT MEMORY — migration 0139
   (`clinic_profile.guardian_state` + `guardian_alerted_at`), pure
   `shouldAlert` (a NEW or CHANGED problem interrupts immediately, the SAME
   one only every `RE_ALERT_DAYS`=7), the daily `guardian` cron; the stamp
   moves ONLY on a delivery that landed, so an outage never buys a problem a
   week of silence. (3) the AUDIENCE LOCK — migration 0140 `platform_config`
   + `lib/services/platform-config.ts`; the Guardian can report to the owner
   OR to the practice itself, and it **ships locked to the owner**. Only the
   platform owner opens it (`setGuardianAudienceAction`, the control on the
   Guardian panel); every read FLOORS at 'platform' (missing row, unreadable
   DB, malformed value, wire input) so nothing undefined can start the
   machine talking to customers. Even unlocked, only `clinicActionable`
   findings reach a practice — a switch they turned off, or a stall worth a
   conversation. SILENCE and repeated FAILURES stay with Dream Create at
   every setting: those are ours to fix, and telling a clinic would hand
   them alarm with no lever. A clinic-bound finding is written as a
   `guardian_note` ledger entry in the clinic's own voice (registered in
   `lib/autonomy.ts`, auto-by-default because it only ever REPORTS, and
   deliberately NOT in `GRANTABLE_CAPABILITIES` — there is no judgment to
   hand over) and the owner is NOT also emailed: one problem, one report.
   ONE alert memory serves both audiences by design (the stamp means "this
   problem was reported", not "reported to X"). The note is READ back by
   `getActiveGuardianNote` + the amber heads-up card on the clinic Overview
   — without that the sentence would be invisible (the note carries
   `detail.report`, so it is not work and appears in no standup count or
   story; the card is its ONLY clinic surface), i.e. a report nobody reads. It self-expires with the re-alert window, is
   RE-VERIFIED against live switches at render (telling a practice something
   untrue about their own settings is worse than saying nothing), and
   RE-CHECKS THE LOCK on the read — without that, "Keep it to me instead"
   would be a lie for a week, since notes written while open would keep
   rendering after it closed.
   NOT seeded in the demo on purpose: the demo org is excluded from the
   sweep, and the audience lock ships closed, so seeding one would
   demonstrate a surface no real clinic can currently reach. (4) PROPOSAL-ENGINE
   OBSERVABILITY — slice 1 shipped the failure vocabulary and the Guardian's
   three-strikes-is-`blocked` rule and then NOTHING called it, so that whole
   branch was dead in production; the generator driver now records a break
   into the clinic's own ledger under the capability that broke
   (`STEP_FAILURE`), with the org-level "engine never got started" case under
   a new registered `proposal_engine` capability (auto-by-default, not
   grantable — it is how every ask-first job reaches them, not a job to hand
   over). The load-bearing part is `recordEngineFailure`'s `onceWithin` window: the
   cron ticks HOURLY, so undeduped one stuck generator writes 24 rows a day
   into a clinic's story and trips the alarm before lunch on day one — at one
   strike per day, `FAILURE_ALARM_COUNT` means DAYS of a broken thing. Our own
   bookkeeping steps (reconcile, sweep) map to `null`: their failure is real
   and goes in `errors` for the platform, but it is not a sentence a clinic's
   story should carry. An unreadable ledger records ANYWAY (a duplicate row is
   cheaper than a swallowed break). Also fixed here: `openProposals` had been
   collected per clinic since slice 1, cost a query every sweep, and was read
   by nothing while its own comment claimed it coloured the recommendation —
   it now appends the `PILEUP_COUNT` clause to findings that actually reach
   the owner, and still never changes the state (a pile-up is a fact about the
   person, not the machine). (5) THE SHARED BRAIN — "no
   individual clinic has to be smart, because the platform already knows."
   Pure `lib/shared-brain.ts` + `lib/services/shared-brain.ts`; the first
   thing it learns is WHEN TO SEND (the hardcoded `SEND_HOUR_LOCAL = 10` in
   retention-automation.ts, a reasonable guess somebody made once, is now a
   learned default threaded through `automationSendAt`). THE PRIVACY LINE:
   correlating a send with an open needs the recipient's address, so that
   join happens INSIDE Postgres (`sendHourStatsQuery`) and nothing but
   `(hour, sent, opened, clinics)` crosses into application memory — the
   stored value is one integer. Three floors stop a learned default being
   worse than the guess it replaces: MIN_SENDS_PER_HOUR (a 100% open rate on
   four sends is not a finding), MIN_CLINICS_PER_HOUR (this is the floor that
   makes the word "cross-clinic" TRUE rather than "one big clinic has a
   habit"), and MIN_LIFT (only move off the default by a real margin, or the
   platform's send hour wobbles weekly chasing noise). Hours are confined to
   LEARNABLE_HOUR_MIN..MAX so the brain can never discover that 3 AM sends
   get opened nicely (by insomniacs, hours later) and start mailing patients
   overnight. It SHIPS INERT on purpose — with one live clinic nothing clears
   the clinic floor, which is correct behaviour, not a bug — and the
   `SharedBrainCard` on the platform Overview says "Still learning" out loud,
   because a learned default nobody can inspect is indistinguishable from a
   magic number. `resolveSharedBrain` floors every failure path (a stored 25,
   a "10", a null all resolve to 10) since this value reaches a SCHEDULER; a
   rejected hour is never reported as learned. A failed learning pass never
   OVERWRITES what was known — "we lost the database for an hour" must not
   read as "we un-learned the best send hour". `writePlatformConfig` is now
   the shared jsonb-merge writer (top-level keys replace; every writer owns
   its own key), with `setGuardianAudience` riding it. THE SAMPLE IS THE
   POPULATION THE HOUR ACTS ON (round-14 audit): the aggregate counts
   AUTOMATION campaigns only (`automation_key is not null`), because the
   learned hour drives exactly one thing — `automationSendAt` — and pooling
   human-made blasts compared CONTENT before it compared TIME, a confound
   the three floors cannot bound (they bound sample size and margin). That
   restriction surfaced WHY the brain was inert rather than merely
   under-fed: every automated send aimed at the hour in force, so one bucket
   filled and nothing was comparable. The EXPLORATION ARM (2026-07-31,
   `explorationHourFor`) is the answer — ~20% of automation campaigns go at
   an alternative daylight hour, deterministically, keyed per campaign so
   one practice lands in both arms.
   Phase 5+ new limbs proposal-first. **Limb 1 — THE CONTENT CALENDAR,
   SHIPPED 2026-07-31** (audit not yet run). The design test ruled out the
   obvious build: a month grid with drag-and-drop slots and an empty state
   reading "plan your content" is a queue of raw work wearing a calendar's
   clothes, and a practice with nobody to staff it ends the month with an
   empty grid and a small feeling of failure. Instead the machine notices
   the weeks ahead are empty, WRITES THE WHOLE PLAN, and asks one question.
   NOTHING NEW IS STORED — a plan is a proposal, and approving it creates
   rows the existing rails already understand (a `social_post` scheduled
   through the same composer the clinic uses by hand; a `blog_post` with
   `status='scheduled'` that the existing publish-scheduled-posts cron flips
   live), so a `content_plan` table would have been a second home for facts
   the schema already holds. Pure `lib/content-calendar.ts` (the plan's
   shape: PLAN_SIZE=4 across PLAN_HORIZON_DAYS=28, WEEKDAYS ONLY —
   deterministic so a re-draft doesn't shuffle under a practice that already
   read it — the article at position TWO so the card opens with something
   quick, `validatePlanItems` treating model output as untrusted input,
   `paragraphsToHtml` escaping on the one path that ends on a public page) ·
   service `lib/services/content-calendar.ts` (the horizon read across BOTH
   rails; `countHorizon` returns null on a failed read and every caller
   treats null as FULL — erring toward silence) · generator
   `generateContentPlanProposals` (AI-drafted, skips when AI is off, monthly
   sourceKey, `recentlyDeclined`, thin-horizon test) · executor
   `executeContentPlan`. Two load-bearing decisions: (1) the SCHEDULE IS
   RESOLVED AT APPROVE TIME, not at draft time — a card approved a week
   later would carry dates already past, which both rails correctly refuse,
   so the whole month would fail for the crime of being thought about; the
   card says so out loud (`PLAN_DATE_CAVEAT`) because shifting a promise
   silently is worse than not making it. (2) This is the first executor
   whose work is NOT ATOMIC, so it carries a `payload.done` map (index → row
   id) stamped the moment each row is durable: a retry RESUMES rather than
   republishes, and an article orphaned between "blank draft created" and
   "scheduled" gets FINISHED rather than skipped or duplicated. The
   staleness check runs only on a FIRST attempt — on a resume the horizon is
   full of the plan's own half-finished work, and reading that as "the
   clinic filled the month themselves" would strand every row already
   scheduled. `content_plan` is registered ask-first and deliberately NOT in
   `GRANTABLE_CAPABILITIES`: handing over one post is a bounded yes, handing
   over four weeks of a practice's public voice unseen is a different order
   of thing. A MUTUAL STAND-DOWN keeps it and the one-off social generator
   from both answering the same silence in one tick. The forward report
   ("What's going out", Growth hub) renders ONLY when something is coming —
   an empty grid captioned "plan your content" is the surface-to-operate the
   doctrine rules out.
   **Limb 2 — THE EMPTY CHAIR, SHIPPED 2026-08-01** (audit runs at the END of
   the phase, not per slice — owner ruling). The design test ruled out the
   utilization dashboard: "your week is 43% booked", with a gauge and a trend
   arrow, hands a busy practice a number and a feeling and no work done. A
   gauge has never filled a chair. So the machine reads the clinic's OWN
   hours, chairs and booked visits, sees which days in the near window will
   sit half empty, writes the invitation naming those days, and asks once.
   NOTHING NEW IS STORED and NO new read surface ships — the week's shape is
   already fully determined by hours + chairCount + appointments, and a
   utilization column would be a cached derivation that goes stale the moment
   somebody books. Pure `lib/empty-chair.ts` (FILL_WINDOW 3..9 days out —
   far enough that an invitation can be acted on, and exactly SEVEN days so a
   weekday never appears twice in a card that names days by weekday;
   SOFT_DAY_RATIO 0.5, MIN_SOFT_DAYS 2 because one quiet day is a Tuesday,
   MIN_DAY_OPENINGS 6 so half of a four-slot day isn't a campaign; the
   code-owned anti-shame copy; `planStillTrue`) · service
   `lib/services/empty-chair.ts` (reads the window a DAY AT A TIME through
   `getSlotsForDay` — the single home for what counts as an opening, whose
   rules are intricate enough (multi-chair overlap, visits running into the
   open window, cancelled/no-show not blocking, whole-visit-fits-before-close,
   DST-aware hours) that a faster bespoke aggregate would be a second home
   that disagrees the first time either is touched; days the clinic is CLOSED
   are left OUT, not reported as 100% open; `safeWindowLoad` returns null on a
   failed read and null is never an empty week) · generator
   `generateScheduleGapProposals` (WEEKLY `weekKey` cadence — an empty chair
   is a weekly fact; NO AI, so it keeps working for a practice whose key
   expired; needs ≥8 reachable due patients and nothing already sent or
   scheduled) · executor `executeScheduleGap`. The card is PERISHABLE by
   construction — it names specific days — so the executor re-reads the window
   at the tap and RETIRES rather than sends if any named day has filled or
   arrived (`planStillTrue` demands EVERY named day, not some: the email names
   them all). An unreadable window does NOT veto an explicit human yes, the
   mirror of the generator's silence. `schedule_gap` is registered ask-first
   and NOT grantable — the practice may know something about next Thursday
   that the schedule does not. It shares the AUDITED campaign send protocol
   with `outreach_campaign` rather than forking it (`CampaignExecOpts`:
   `extraStaleness` + `sentSummary`/`recoveredSummary`), and stands down
   mutually with it since both reach the same recall audience.
   `BOOKING_BUTTON_CAPABILITIES` (lib/autonomy.ts) now single-homes the "this
   send appends a Book a time button" disclosure the Approval Inbox card
   makes, guarded by `tests/journey/booking-button-disclosure.test.ts`;
   `schedule_gap` also joins `PATIENT_INBOX_CAPABILITIES`. Not seeded in the
   demo on purpose: the demo already carries the recall card, and seeding both
   would show a state the mutual stand-down means no real clinic can reach.
0a. **THE ONBOARDING OVERHAUL (2026-08-05, owner: "make this a project,
   not a sweep").** Research phase DONE — read `docs/onboarding-overhaul.md`
   FIRST (current-state audit incl. the five contradicting readiness
   surfaces + the ghost schedule + the GBP website-button blind spot that
   cost Mammoth Spring all its traffic; GBP API/vendor landscape — native
   `locations.patch websiteUri` works, gate is the one-time Basic-Access
   application; competitor + activation research — nobody in dental does
   self-serve onboarding, checklist completion medians ~10%, GBP-as-
   onboarding is unclaimed ground). Proposed shape: Phase A GBP listing
   truth (detect/guide/verify + UTM channel) → B readiness resolver → C
   onboarding as the employee's first week (setup asks ARE proposals;
   booking request-mode until hours confirmed) → D GBP write-back.
   **Phase A slice 1 SHIPPED 2026-08-05** (LISTING TRUTH end-to-end;
   Phases A+D merged the day Zernio's published OpenAPI v1.0.4 revealed a
   locations.patch proxy — no Google application needed): migration 0146
   `clinic_profile.gbp_listing` stamped by every GBP sync (the sync's
   normalizer also grew the summary-sibling shape fork — the current
   Zernio response nests a derived `location` summary beside top-level
   fields, and the old unwrap would have swallowed hours/website);
   pure `lib/gbp-listing.ts` (forgiving URL compare — scheme/www/slash/
   query are noise, junk degrades to 'unknown' never a false mismatch;
   `buildListingWebsiteUrl` UTM tags + `isGbpTaggedAttribution` reads the
   same marker); `gbp_website_fix` proposal (registered ask-first, NOT
   grantable — edits the practice's PUBLIC listing, no cadence to hand
   over; generator is AI-free, monthly sourceKey bucket, files ONLY on
   mismatch/missing + verified + connected — 'unknown' says nothing and
   an unverified listing files nothing since Google won't publish the
   edit; executor via `updateGoogleBusinessWebsiteUri` (the spec-path PUT)
   with live staleness re-check at the tap — already-correct retires
   rather than re-writes, since ANY edit can trigger a listing re-review —
   re-read-after-write because Google strips params, refused-write keeps
   the card and names the by-hand path; sweep retires healed cards through
   closeRecoveredProposal, attribution = attempt marker + snapshot 'ok');
   'gbp' lead channel ("Google profile") keyed on the utm_campaign marker
   ahead of search. **THE GREEN-LIT BUILD ORDER IS COMPLETE (2026-08-13):**
   Phase B readiness resolver (`lib/readiness.ts` + `lib/services/
   readiness.ts` — ONE truth layer grading ready/attention/waiting/todo/na,
   the five contradicting surfaces re-pointed) · the go-live lever (0147
   `site_live_at`; new clinics' sites start private, one deliberate act
   publishes; existing clinics grandfathered) · Phase C setup-as-Inbox-cards
   (`setup_hours`/`setup_chairs`/`setup_booking_mode`/`setup_texting` in
   lib/autonomy.ts — day-0 asks ARE proposals, ask-first, not grantable) ·
   the invite door (managed provisioning carries the prospect DOSSIER —
   brand color/logo, phone, address, timezone, Google place id —
   `lib/services/clinic-provisioning.ts`) · SMS
   kickoff + the included segment budget · the trial-expiry KILL (owner
   ruling; see the Trial subsystem entry) · the NexHealth arc through
   write-back v1 + real-slots booking (see the stack entry). Build log for
   ALL of it: docs/onboarding-overhaul.md. Owner actions pending: optional
   Google Basic-Access application as vendor insurance; Mammoth Spring
   needs THEIR GBP connected once they recover their Google login. The one
   surviving open question in the doc: setup-fee/positioning (Q5). Further
   onboarding polish now rides docs/RELEASE.md (R4's stranger test).
0b. **Dentistry-type site templates** (task #69, design-first —
   own session). The rails are live: template registry +
   `lib/clinic-site-theme.ts`, /website/templates gallery w/ per-card live
   iframes, /site/[slug]/tf/[template] preview frames, Draft→Publish.
   Read DESIGN.md + DESIGN-SYSTEM.md + docs/STRUCTURE-AUDIT.md first.
1. **ROTATE / REVOKE secrets shared in chat** (user's action item). Identify
   each by its LAST FOUR in the AWS/Stripe/Resend console — full key ids are
   deliberately NOT written here (GitHub push protection blocks them, and a
   repo is the wrong home for them regardless):
   - Stripe restricted key `rk_live_…` — revoke, no longer needed.
   - AWS access keys ending **…H5M55** (rotate), **…4CWFS** (dead — delete),
     **…OJGLOI** (rotate). All three are on the `dreamcrm` IAM user.
   - Resend key `re_BZDw…` — mint fresh, swap in Secrets Manager, delete the
     dead `re_T8fyc…`.
   - Stedi API key ending **…AYEV9** (shared in chat 2026-09-30; it is a LIVE
     key — two real checks were billed proving it, and since 2026-10-07 it
     is THE key in production) — rotate in the Stedi portal, then re-run
     `STEDI_API_KEY=<new> ./scripts/setup-stedi-aws.sh --mode live
     --confirm-baa` (the swap forces the redeploy); mint a separate TEST key
     for mock development.
   - AWS access key ending **…JBXN** on the `Claude` IAM user (uploaded into
     chat 2026-10-01 for the Stedi AWS setup; the user carries
     AdministratorAccess) — scope it down to Secrets Manager + App Runner, or
     rotate it once the setup script has run.
2. **The finishing pass is CLEAR** (2026-07-02) — every item in
   `docs/FINISHING.md` is fixed, decided, or accepted. That doc is now
   FROZEN history: during the release program, new defects go to
   `docs/RELEASE.md` Part 5 (the program's ledger), not FINISHING.
3. **Inbound email replies → `/messages` — LIVE (2026-07-23).** Resend
   inbound domain `in.dreamcreatestudio.com` verified, MX + DKIM at name.com,
   `INBOUND_REPLY_DOMAIN` set, webhook rebuilt on the www host with ALL
   events (the old one pointed at the bare apex and had been auto-disabled —
   delivery/opened receipts were silently dead until this repair) + open
   tracking on. Human verification still worth doing: reply to a clinic
   email, watch /messages.
4. **OD vendor portal approval** (in flight) — DOWNGRADED to platform-ops
   insurance (2026-08-19, owner ruling): the self-serve Open Dental connector
   path was REMOVED from the product (catalog card, Customer-Key form, detail
   page — /integrations/open-dental 308s to /integrations/pms); OD practices
   connect through the NexHealth bridge like everyone else. The OD-direct
   provider code (lib/services/pms/open-dental.ts + connectOpenDental) stays
   INERT — if approval ever lands, it's an ops-side bind option, not a
   customer door.
5. **SMS — machinery COMPLETE, waiting on the first real carrier
   registration (see the stack entry for everything shipped).** Remaining,
   in order: (1) a real clinic submits the /integrations/sms form → the
   first live A2P registration verifies the AWS field paths (they cannot be
   integration-tested from CI — a wrong path degrades to
   REQUIRES_UPDATES/brand_action_needed, visible, never silent); (2) on
   approval + a provisioned number, the SNS two-way wiring (commands
   printed by scripts/setup-sms-aws.sh) TOGETHER with flipping
   SelfManagedOptOutsEnabled; (3) the honesty flip LAST (marketing pages,
   catalog availability, the disabled composer options).
6. **Platform webhook idempotency** shipped; review auto-send is anchored to
   `completedAt` with a 7-day ask-while-fresh floor (2026-07-14) — CLOSED.
7. **Phase 4's six named open items** (docs/AUDITS.md certificate, 2026-07-31):
   (1) ~~`recordEngineFailure` has only two producers~~ **CLOSED
   2026-07-31**: `lib/services/engine-failures.ts` is the registry (one
   table, one helper, one throttle — not six hand-written call sites) and
   all six producers report: reminders, scheduled campaigns, retention
   automations, review sync, GBP sync and PMS sync. New capability
   `pms_sync` registered. One failure per producer per clinic per DAY (the
   crons tick every 15 min), and deliberately NOT `dedupeAcrossOrg` — unlike
   the proposal engine's five steps these are independent subsystems, so
   reminders and Google sync breaking on one morning are two facts; (2) ~~the shared brain needs an EXPLORATION ARM~~ **CLOSED
   2026-07-31**: `explorationHourFor` sends ~20% of automation campaigns at
   an alternative daylight hour, so there is finally a second qualifying
   bucket. DETERMINISTIC (a retry schedules identically to the original) and
   keyed per CAMPAIGN — the key carries the org AND the date, so one
   practice lands in BOTH arms across days; assigning by clinic would have
   compared hours that were also different practices, the confound round 14
   refused to ship. Residual confound is DAY OF WEEK, bounded by the 90-day
   window and documented rather than hidden. The hash needed a MurmurHash3
   avalanche finalizer: raw FNV-1a's high bits barely move across keys that
   differ only in a trailing date, and the first draft put all 90 of one
   practice's daily campaigns in the same arm. The owner's card says the
   exploration is running; (3) ~~a per-audience alert memory~~ **CLOSED
   2026-07-31** (migration 0142 `guardian_clinic_state` +
   `guardian_clinic_alerted_at`): each audience keeps its own stamp, so the
   two cadences are independent and `ownerWasTold`/`clinicWasTold` are
   LOOKUPS rather than the inference from today's signals that round 12
   caught inverted in its principal case. Telling the practice no longer
   moves the owner's clock; (4) ~~the clinic half can only say bad news~~
   **CLOSED 2026-07-31**: `clinicRecoveryNote` closes the two findings a
   practice can be told about, keyed off their own memory. A receipt, not a
   report — no number, no next step, no request — because a machine that
   names the problem owes the person the moment it clears;
   (5) ~~the sweep's census does not reconcile~~ **CLOSED 2026-07-31**:
   `GuardianSweep.census` is `{eligible, assessed, unreadable}` and adds up
   by construction — every eligible org either produced a report or was
   dropped by its own failed read, there is no third door — surfaced on the
   run result, the heartbeat and the panel (only when it does NOT
   reconcile, because a balanced census is not news); (6) ~~the sweep
   aggregate still trusts a stored timezone~~ **CLOSED 2026-07-31**: both
   platform-wide aggregates resolve the zone through `pg_timezone_names`
   (the authority Postgres itself uses) instead of a bare `coalesce`, which
   guards NULL only — so an unrecognised legacy row falls through to the
   default rather than raising and blinding the watcher for every OTHER
   clinic.
8. Misc deferred: Zernio review webhooks (hourly cron covers today), FB reply
   (no Zernio endpoint), per-staff booking widgets, patient-view audit log, 2FA,
   per-location booking. (`push_everything` was already dropped in 0114.)

