# Journeys — Connected Competition Platform (001)

**Contract**: ILWIR-A3-20260904 · **Author**: Luna (contract, not code)

For each journey: **SEE** (what the user sees) · **CLICK** (what they do) · **SERVER**
(what the server does — boundary only; the owning contract is
`contracts/module-contracts.md`, `contracts/section-contracts.md`, and `spec.md`) ·
**BACK** (what returns to the user) · **IF IT FAILS** (what breaks and what the user
must see, per FR-012/014/017 and 003 R-003-003).

Global rules that apply to every journey: the section shell and state vocabulary of
`ui-contract.md` (ready/empty/unavailable) · all strings through `t()` in seven locales ·
HitPay sandbox only (FR-037) · no surface invents truth the database does not store
(Principle V) · evidence classes are separate (FR-140): source-green ≠ deployed ≠ live.

Route inventory note: the canonical public shapes are in `src/lib/routes.ts` and
`docs/design.md` §5 (`/club/$slug`, `/clubs/$id`, `/sessions/*`, `/tournaments/*`,
`/compete`, `/host`). Where this document names a wizard or console path it follows
FR-117 (`/clubs/:id/teams/new`) and the admin surface (`/admin/*`); organizers use the
league console. A route that does not exist yet renders `unshipped`, never a stub link.

---

## J1 — Visitor discovers a club (US11, US12; FR-121, FR-125, FR-128)

- **SEE**: Clubs tab → Mine / Explore / Hubs (FR-120). Directory cards answer the join
  decision without a tap: crest, name, location, sport, member count, activity indicator,
  free/paid state (FR-125). Verification is not displayed (no source — FR-E40 blocked).
  Hubs are explained on-surface as public meeting spaces (FR-120).
- **CLICK**: name search; primary filters (name · sport · city) then Apply reveals the
  rest (FR-128); tap a card.
- **SERVER**: read-only directory query on the sanctioned public projection (C2 rule —
  the club public preview serves id, name, slug, description, logo, banner, region,
  member_count, sport; `section-contracts.md`).
- **BACK**: the full club page in canonical section order (FR-016), first visitor state.
- **IF IT FAILS**: a rejected read renders "couldn't load" with FR-014 fields; an
  authority-filtered read renders `restricted`; a genuine zero renders `empty` naming the
  next action. A zero that was actually a failure is the SC-001 defect class.

## J2 — Member joins instantly, or requests access (US7, §3.4; FR-018, FR-024, FR-025)

- **SEE**: slot 2 of the canonical order carries the member action. A Free visitor to a
  free club sees **Join Free**; a private club shows **Request to join**; a club with a
  paid product shows its paid door (only if enabled — FR-024). The owner sees none of
  these; the owner ladder is Enter Club Room · Manage Club · Invite Members · Create
  Session · Create Team · Create Announcement (FR-018).
- **CLICK**: the one primary action (FR-025 — five actions never blurred); or Buy club
  membership → FR-032 disclosure → payment provider.
- **SERVER**: free join = membership row; private join = request row pending approval
  (approval chain exists — Agent 2 lane, HANDOFF 2026-09-01); paid join = payment path
  with recipient = the club, ILWIR not the recipient (FR-022/023), duplicate submission
  cannot double-charge (FR-036).
- **BACK**: slot 2 re-renders in place (FR-016b — the state changes the slot's contents,
  not the shell). Paid: stated payment-status surface (FR-032a).
- **IF IT FAILS**: join rejection = `failed` on the action, existing membership state
  declared safe (FR-014). Paid: sandbox refusal or webhook failure surfaces as a visible
  payment failure; staff can see and retry a failed webhook (FR-035). No silent
  half-member state: a failed publish/join leaves a recoverable state (FR-116 principle).

## J3 — Owner creates a league or tournament (FR-066, FR-090; organizer console)

- **SEE**: organizer/staff surfaces render only to authorised viewers (FR-066). Creation
  asks for format explicitly — the league format has three values and every read handles
  all three (spec §7 League entity).
- **CLICK**: create league → fill format/divisions/fees → submit; or create tournament
  with its origin recorded — direct registration or league playoff (FR-090).
- **SERVER**: creation mutations at the owning server boundary; a playoff-created
  tournament links back to its source season (FR-090, 003 FR-003-010). RLS unchanged;
  least privilege intact.
- **BACK**: the competition surface with the recorded origin; admin and organizer see the
  same close/override semantics later (003 FR-003-002).
- **IF IT FAILS**: creation failure names what failed and preserves entered input (FR-014
  applies to the form; FR-111 draft principle). A wrongly-dispatched operation is the
  003 FR-003-001 defect class (admin season dispatch) — never infer format from a
  generic row component.

## J4 — Member registers for a season (FR-032, FR-119a, FR-127; competition-pricing)

- **SEE**: the entry surface shows the fee as a listing property — the card, the detail,
  and the summary show ONE number (FR-127): base price, member discount, promo discount,
  final amount, currency, recipient (FR-032), service fee as its own line if one exists
  (FR-032a; none passes one today — owner decision R2 UNVERIFIED, `null` renders nothing).
- **CLICK**: register → review FR-032 summary → promo code entry (optional) → confirm →
  payment provider (if a fee) → return to a stated payment-status surface.
- **SERVER**: pricing computed in the shared competition-pricing boundary (C3): Elite
  10% / Pro 5% / ILWIR+ 0% / Free 0% (FR-030) via `memberDiscountPct` — no literals; a
  promo zeroes the member percentage, never stacks (FR-031); the registration mutation
  runs server-side roster/eligibility rules (server-side, per the A10 fix).
- **BACK**: registered state; payment state (unpaid/pending/paid/refunded/failed) and
  receipt link where one exists (FR-079s).
- **IF IT FAILS**: pricing surface failure = `failed` naming scope (FR-014). Payment:
  failed/cancelled/duplicate payment and webhook retry are audited in FR-033's chain;
  HitPay stays sandbox (FR-037). The user never sees a charge confirmation the provider
  did not confirm — in-main ≠ live (Constitution 1).

## J5 — Team created THROUGH season registration (FR-117, FR-118, FR-119; US13)

- **SEE**: `/clubs/:id/teams/new` opens by selecting an eligible open season; no eligible
  season renders a plain statement + next real action, never an empty selector (FR-119c).
- **CLICK**: select season → sport & format → name team → confirm club identity → add
  captain/manager → invite players → roster validation → fee & discount review (FR-119a)
  → submit for approval (FR-117's eight steps).
- **SERVER**: roster size enforced SERVER-SIDE in the registration path, reusing
  `validateRosterSize` (football 11v11, futsal 5v5 — FR-050; the client-only defect A10 is
  fixed and guarded); the team is created only as part of season registration — orphan,
  season-less teams are forbidden on this or any path (FR-118).
- **BACK**: team pending season approval; the club page's teams slot lists it through the
  sanctioned public projection (FR-051).
- **IF IT FAILS**: illegal roster rejected server-side with a nameable rule (which sport,
  what limit); wizard step failure preserves prior steps (FR-119b back/draft parity with
  FR-111/112). A roster check that exists only in the browser is the exact regression
  tasks-fix-pass Phase 3 exists to prevent.

## J6 — Players join sessions (US12; FR-070, FR-071, FR-079r)

- **SEE**: session discovery is free (FR-070); map provides search-nearby, permission
  state, city fallback, sport/date/distance filters, markers, previews, join/RSVP,
  map/list toggle, saved places, report-incorrect-location (FR-071) — fully usable
  without location permission (FR-079b). Cards carry every decision datum: date with
  weekday, time, teams/format, venue with its area, joined/total token, price per slot
  (FR-126). Weather in plain language with units (FR-074/075), locale-default toggle
  (FR-076), source + update time (FR-077), forecast-labelled (FR-078), indoor-appropriate
  messaging (FR-079).
- **CLICK**: open session → RSVP in/late/out → (if fee) FR-032 summary → pay or upload
  proof per the session payment rules; every time shows a stated timezone (FR-079u).
- **SERVER**: capacity rules server-side; RSVP mutation; viewer RSVP state and attendance
  state recorded as separate facts (FR-079r); chat visible to participants only (FR-079t).
- **BACK**: RSVP state on the surface; attendance remains a record of what happened, not
  an intention.
- **IF IT FAILS**: navigate handoff failure shows alert + address + copy — never silent
  (FR-079f); map state failure names itself (FR-079a analog for weather: stale weather is
  its own state); a session whose host never uploaded a DuitNow QR shows honest copy — a
  paid session cannot exist without one (AGENT_RESUME_GUIDE session money rules).

## J7 — Results confirmed (FR-092, FR-093; T134 VERIFIED, T135 PARTIAL)

- **SEE**: match sheet with submitted result; disputes carry a resolution path ending in
  an audited staff decision (FR-092).
- **CLICK**: submit/confirm result; or open dispute with a reason.
- **SERVER**: confirmation mutates the result boundary; a dispute opens a dispute record;
  resolution requires staff with actor, reason, before/after, timestamp, audit (003
  FR-003-013). Progression advances the next match through a named, tested server
  boundary or returns a precise blocked state — silent omission is not acceptable (003
  FR-003-012).
- **BACK**: result state on the bracket/standings; dispute state to both parties.
- **IF IT FAILS**: the player-side dispute journey is carried UNVERIFIED (flow-audit
  T135; annotation A18) — do not present it as verified. A confirmed match is protected:
  bracket regeneration refuses to erase completed results (T134 verdict, 003 FR-003-011).

## J8 — Honours / XP / Reward Points stay separate (004 §6c binding; FR-E76/E77; 005 §3)

- **SEE**: the four-score taxonomy renders each score under its own name and source. The
  MCP progress surface labels its figure XP and includes no Honours, standings, or Reward
  Points (005 FR-M03). "Honours" is the term shown — never the internal name "Kotam"
  (locked decision).
- **CLICK**: none — this is a display-and-accounting contract.
- **SERVER**: XP truth stays authoritative; paid boosts are additive and activate only
  after confirmed payment (AGENTS.md). `flex_honours` rows are excluded from BOTH
  `xp_to_reward_points` AND `xp_events_apply_boost` triggers (migration
  `20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql` — both guards, no
  balance rewrite, non-retroactive); Honours awards are idempotent on a stable key with
  actor/match/result metadata (FR-E77). A player's XP total is `SUM(xp_events.amount)` —
  the `select("xp")` zero-for-everyone defect is fixed and guarded (005 B1/FR-M03).
- **BACK**: each surface shows one score, labelled, from one source.
- **IF IT FAILS**: a reconciliation failure (T033-of-004 style gate) blocks the exclusion
  phase — never ship the read-side exclusion before the backfill proof. Any surface
  reading one score and reporting it as another is the SC6-of-005 defect class.

## J9 — Season closes after validation (US15, FR-080/081/082; D1 both triggers)

- **SEE**: readiness checklist before close: end-date reached, unplayed fixtures,
  disputed sheets, played-without-signoff, unpaid teams (`season-close-readiness`,
  Agent 2 lane). Control stays enabled; override demands a typed season name and an
  audit row with exact outstanding counts re-derived server-side.
- **CLICK**: organizer console or admin surface → close (or override with reason); or
  the scheduled trigger fires (D1: both triggers, one guard).
- **SERVER**: team seasons dispatch to `closeLeagueSeason`, flex seasons to
  `closeFlexSeason` — format never inferred from a generic row (003 FR-003-001, the
  admin-dispatch defect); the same readiness + idempotency boundary serves manual and
  scheduled close; a second or concurrent trigger returns the existing final (003
  FR-003-003); standings sort PTS → goal difference → goals scored, qualifiers notified
  (phase-9-audit evidence lines).
- **BACK**: one qualifier set, one bracket, one notification batch; re-run reports
  "already closed" (US15). A not-ready season names the unmet condition (FR-082).
- **IF IT FAILS**: a close failure before final creation leaves the season retryable and
  names the reason (003 FR-003-004). The known residual: the close handler does not yet
  hard-block on `isReady` — enforcement lives in the UI prompt + audit (HANDOFF 2026-09-01
  NOT DONE). No season-close scheduler job was found in the migration set (FR-080's
  automatic leg) — the scheduled trigger must not be claimed live.

## J10 — Promotion, relegation, playoffs published (FR-E20; FR-083/084; flex finals)

- **SEE**: standings publish their tie-breaker order on the surface that displays them
  (FR-083); qualification rules visible before the season ends (FR-084). After close:
  division movements recorded per player with the standing that caused it (FR-E20);
  playoffs/finals visible with their origin link (FR-090).
- **CLICK**: view standings → view qualification → view the published playoff/final.
- **SERVER**: movement deterministic from published standings, reproducible, idempotent —
  re-running season close never double-moves (FR-E20); movement is never purchasable;
  `pickSmartDivision` assigns at registration only and is not a movement engine (004
  evidence); ILWIR staff own official competition (Principle XIII); automatic vs
  staff-approved movement waits on E2. Team-league close creates the playoff BEFORE
  marking the season completed (phase-9-audit: `leagues.functions.ts:812-835`).
- **BACK**: published bracket/qualifier set; per-player movement notification, quiet
  hours in Kuala Lumpur time (FR-E20 notification dependency; FR-130).
- **IF IT FAILS**: a movement record that cannot be reproduced from standings is a
  fabrication — block, don't publish. The flex-vs-team close parity gap is recorded
  (phase-9-audit: no shared close contract proves parity) — the surface must not claim
  uniform rules across both formats until one exists.

## J11 — Staff recover exceptions (US14, FR-100/101/102; 003 staff controls; 005 lane)

- **SEE**: staff interface exposes cancellation, postponement, result voiding,
  force-confirm, refund — each showing affected records and notification impact BEFORE
  commit (US14.2, 003 FR-003-021). The admin surface shows the season checklist above
  Close with typed override.
- **CLICK**: recovery action → confirm with reason → commit.
- **SERVER**: sensitive actions capture confirmation, reason, affected records, staff
  identity, timestamp, audit entry, notification impact (FR-100); refunds expose
  requested / provider-sent / confirmed / failed / retryable as distinct states — a
  local `pending_refund` flip alone is NOT a completed refund (003 FR-003-022); a failed
  HitPay webhook is visible and retryable, replaying only the safe settlement step with
  HMAC + idempotency intact (003 FR-003-032); session cancellation uses a
  purpose-specific permission — `canSuspend` is not reused without a tested policy
  decision (003 FR-003-020). The MCP lane mirrors the same rules: `requireStaff` fails
  closed (`role_check_failed`, never ok-on-error), refusal happens before any query, and
  every staff write is audited (005 FR-M01/M04/M05).
- **BACK**: outcome states, not optimism: refund states, retry availability, audit row.
- **IF IT FAILS**: any recovery requiring a direct database edit is recorded as a MISSING
  FEATURE, never accepted as procedure (FR-102, 003 FR-003-023). A provider refund that
  was never executed must not display as refunded.

## J12 — MCP follows the same authorization and audit rules (005; Principle XIII)

- **SEE**: `specs/005-mcp-staff-operations/capability-matrix.md` — one row per registered
  tool with auth mode, DB client, and whether it writes; kept true by a test (FR-M06).
- **CLICK**: an operator (or agent) calls a tool through Ask ILWIR.
- **SERVER**: identical authorization semantics to the browser surface —
  `requireAdmin` unchanged for all 25 existing admin tools (FR-M02); `requireStaff`
  admits any `is_staff()` role narrowed per tool, fails closed on RPC error (FR-M01);
  refusal BEFORE the database call so an unauthorized caller cannot be handed an
  RLS-filtered empty array that reads as "no data" (FR-M04, Principle V); staff writes
  reuse the existing audit helper — a write that fails to audit fails (FR-M05); no new
  database privileges, no RLS change, no widening of who may write (005 §1 non-goal).
  Competition operator tools exist for season close readiness, close, standings review,
  and incident recovery (latest lane commits `e81f3305b`, `8b5d2bd73`).
- **BACK**: machine-readable `error.code` on refusal; true XP on progress (FR-M03);
  audit rows naming actor, tool, target, before/after (US5).
- **IF IT FAILS**: a tool missing from the matrix fails the matrix test — the matrix is
  enforced, not reviewed (SC5). If `has_role`'s body proves exact-match (owner query O1
  still open), `super_admin` is locked out of admin tools — D2 stays undecided until the
  owner answers; no task may assume hierarchy.

---

## Journey dependency spine (what gates what)

```
J1 discover ─→ J2 join ─→ J3 owner creates competition ─→ J4 season registration
                                   │                              │
                                   └── J5 team THROUGH registration ┘
J4/J5 ─→ J6 sessions (free path parallel) ─→ J7 results confirmed
J7 ─→ J9 season close (validation-gated) ─→ J10 promotion/relegation/playoffs published
J9 ─→ J8 score separation maintained across the close
J11 staff recovery is the safety net at every seam; J12 is the same rules through MCP
```

## Honest-status appendix (do not upgrade without the named evidence)

| Claim | Status | Missing evidence |
|---|---|---|
| All J1–J12 server boundaries exist in source | evidenced | — |
| Rendered click-paths for J1/J2/J4/J6 in a real browser | **UNVERIFIED** | browser session (T032/T033/T072/T073/T075/T076/T097/T150 debt; A03–A07) |
| Scheduled season-close trigger (J9 automatic leg) | **MISSING in source** | no cron job in the migration set (FR-080) |
| Promotion/relegation movement engine (J10) | **BLOCKED on 004 E2 + migration** | owner-gated |
| Live notification delivery, quiet-hours in production (J9/J10) | **UNVERIFIED** | live DB + device evidence (FR-140; A18) |
| HitPay live (J2/J4) | **OUT OF SCOPE** | sandbox until explicit owner authorization |
