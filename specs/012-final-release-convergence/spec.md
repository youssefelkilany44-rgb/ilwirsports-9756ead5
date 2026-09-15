# Spec 012 — Final Release Convergence

**Created:** 2026-09-15 · **Phase A compiler:** Astra (senior architect pass)
**Status of this document:** specification only. It defines WHAT must be true for
ILWIR SPORTS to be considered release-converged. It contains no implementation detail
and claims nothing complete.

---

## 1. Why this spec exists

Specs 001–011 each own a vertical and are **not rewritten here**. What none of them owns
is the release itself: the remaining incomplete product journeys, the surviving P0/P1
defects measured against the **live** system, the production-proof requirements, the
integration work, and the owner/external gates that stand between the current
convergence branch and one green remote `main`.

This is the single umbrella for that remainder. Where a requirement duplicates an
earlier spec, the earlier spec stays authoritative and this spec references it.

### 1.1 Measured starting truth (2026-09-15, this session)

| Fact | Evidence | Class |
|---|---|---|
| `origin/main` = `9600f8976714cedbcbfd4d55c8aeabbd9fbff640` | local remote ref; ancestor of worktree HEAD | moved from prompt's `de22a85c` |
| Convergence worktree HEAD = `83c8c14c51c0e2fe76ed93e46e9a6c40886033aa` | `git worktree list`, `git log` | prompt's expected near-start SHA; contains pointer-claimed `9a0b3bf` |
| Cached `origin/codex/commerce-kernel-convergence` = `343b5884d71f...` | `git show-ref` | stale by unknown delta; credentialed fetch required |
| Live store: 12 products / 4 live / 8 archived; 59 orders (9 paid, 50 abandoned); 1 active boost | `admin_store_overview` + `admin_select orders` this session | **PROVEN LIVE** |
| Lovable project `30f83fcd-…`: published, `latest_commit_sha de22a85c`, `agentFinished: true`, DB enabled | Lovable connector this session | editor sync predates `main` by ≥1 commit |
| Live `join_session` still references retired `sessions.gender_restriction`; live schema has `sessions.gender` | `docs/ai/RELEASE_POINTER.md` live recheck 2026-09-15 | **BROKEN — live P0** |
| `authenticated` can still EXECUTE `restock_order_items(uuid)`; `anon`/`authenticated` can SELECT `sessions.qr_token`; XP trigger awards on `attended` without `attended_at` | same | **BROKEN — live P0s** |
| Six owner-gated migrations have zero history rows | same | **OWNER-GATED** |
| Full unit 7,038 passed / build green / tsc 0 | pointer checkpoints `6552972`/`fae3748` | **PROVEN SOURCE ONLY**, not rerun on current dirty tree |
| FCM device delivery, fresh sandbox settlement, deployed TestSprite | pointer | **EXTERNAL-GATED / NOT PROVEN** |
| Worktree dirty: untracked `supabase/migrations/20260915120000_join_session_guarded_rejoin.sql`, modified join regression test, 3 QA JSONs | `git status` this session | **UNRECONCILED** |

### 1.2 Stale evidence explicitly retired

- "FCM registration is completely dead" — stale; live DB contains FCM tokens.
- "Missing local `HITPAY_*` env means deployed HitPay is absent" — false inference; 9
  paid orders and 6 HitPay payment rows exist live. Deployed configuration is discovered,
  not recreated.
- Prompt SHAs `de22a85c` (main) and `83c8c14c` (branch tip as remote truth) — main has
  moved; the remote branch tip is unverified from this shell (GitHub connector 404,
  `git ls-remote` has no credentials here).

---

## 2. Scope

### 2.1 In scope — the release remainder only

| # | Area | Earlier spec of record |
|---|---|---|
| A | Store screen-to-screen incl. HitPay sandbox truth, orders, refund/restock | 006, 011 |
| B | Membership purchase, entitlement, lifecycle honesty | 006 |
| C | Session join / leave / rejoin incl. live P0 defects | 001, 007 |
| D | QR attendance truth + verified XP boundary | 007 |
| E | FCM + in-app notifications; email reliability | 003, 007 |
| F | Flex League journey + rating-history authorization | 001, 003, 004 |
| G | Team League on canonical `league_*` architecture | 001, 003 |
| H | Clubs / chat / tournament journeys | 002, 008 |
| I | AdSense monetization readiness | 010 |
| J | Deen protection | 007 |
| K | Mobile-first UI/UX finishing bar, screen by screen | 007, 009 |
| L | Release convergence: integration, gates, one green remote main | this spec only |

### 2.2 Out of scope

- Rewriting Specs 001–011 or re-doing work they already prove.
- Live real-money HitPay cutover (stays NO without explicit owner authorization).
- Lovable production Publish (owner action only).
- New product surfaces, new architectures, or replacement of existing systems.
- `20260914163500_flex_match_attendance_participation_check.sql` application — excluded
  until a real fixture proves its effect (task T046 decides include/exclude).

### 2.3 Permanent constraints (constitution, binding)

Git ≠ Live (Principle I); one pricing formula (II); RLS + column grants are the security
boundary (III); local/deployed/database/browser/payment/notification are **six
independent claims** (IV); fail closed, no fabrication (V); owner-gated actions named
(VI); worship free and private; HitPay sandbox until owner authorizes live; QR-backed
attendance only; mobile-first accessible reduced-motion-safe; a push to `main` is not a
deploy; honest completion reporting with mandatory NOT DONE.

---

## 3. User scenarios

**US1 — A customer buys real products and is told the truth (P0).**
As a customer I browse the store, search, filter, wishlist, open a PDP, pick a variant
and quantity, see real availability and my member price, check out with promo and
shipping, pay through HitPay sandbox, and land on success, pending or failed states that
match what the server actually recorded — then I find the order in my account.
*Acceptance:* every state shown to me is backed by durable server/webhook truth; no
iframe or optimistic client state ever declares payment success.

**US2 — A member's plan works everywhere it is promised (P0).**
As a member I purchase Plus/Pro/Elite, my entitlement activates from webhook truth and
survives reload, my store discount and sports perks apply exactly where advertised, my
billing history is truthful, and anything not built reads COMING SOON or is hidden.
*Acceptance:* no unavailable perk is ever presented as active; cancel/renewal behave
truthfully or are honestly absent.

**US3 — A player joins, leaves and rejoins sessions without hitting a wall (P0).**
As a player I join within phone, gender, capacity, club/invite and private-approval
rules; a duplicate join is idempotent; I can leave and rejoin without a guard conflict;
if kicked I cannot rejoin; waitlist and capacity transitions behave.
*Acceptance:* the full join/leave/rejoin matrix passes against the **live** function
after the owner migration, with the participant-guard conflict closed.

**US4 — An admin refunds without corrupting money or stock (P0).**
As an admin I refund an order and inventory is restored exactly once under an atomic
order lock; ambiguous outcomes surface an actionable error and an audit record, never a
false success; only service-role may execute the restock RPC.
*Acceptance:* replay and failure cases tested; live privilege verified denied for
`authenticated`.

**US5 — A user is notified in-app and on-device, reliably (P1).**
As a user my FCM token registers, rotates and is cleaned up when invalid; I receive
in-app notifications and device pushes (proven separately), filtered by my preferences
and quiet hours, deduplicated, and tapping one navigates to the right screen.
*Acceptance:* IN_APP and OUT_OF_APP_DEVICE_PUSH are each evidenced independently.

**US6 — Transactional email arrives without spamming anyone (P1).**
As a user I receive session, membership and receipt emails through a pipeline whose
enqueue, provider call, send state, retry, DLQ, suppression and idempotency all behave;
QA never sends to real customers.
*Acceptance:* retry produces no duplicates; the sender-domain rejection and
idempotency-key reuse failures are closed; DLQ raises an admin alert.

**US7 — A Flex competitor completes a real competitive journey (P1).**
As a competitor I register, challenge, accept, schedule, attend, submit a score, confirm
or dispute, and see rating, history, ranking and division — with full rating history
gated to Pro/Elite, Free/Plus receiving only a truthful teaser/count and failing closed.
*Acceptance:* a journey is proven, not table presence.

**US8 — A captain runs a team through a season (P1).**
As a captain I register a team, manage the roster under captain authority, complete
payment if applicable, get approved, see fixtures and squad, submit scores and events,
and watch MVP, standings and season progression — all on canonical `league_*` objects.
*Acceptance:* no obsolete team-identity scaffolding is resurrected; unbuilt steps read
COMING SOON.

**US9 — A member lives in clubs, chat and tournaments (P1).**
As a member I discover and join a club, hold a role, create a team, read announcements,
chat with mute/report/moderation, and enter competitions; tournament entry flows to
bracket, result, dispute, advance and standings.
*Acceptance:* caller-scoped chat reads preserved; journeys proven, not table presence.

**US10 — A visitor sees honest monetization, a worshipper sees none of it (P2).**
As a visitor ads appear only where eligible, consented, correctly placed and CLS-safe,
never duplicating units and never overlapping gameplay, checkout or spiritual content;
as a worshipper the Deen surfaces carry no monetization or manipulative UI at all.
*Acceptance:* Spec 010 eligibility verified; exclusion zones hold in DOM tests.

**US11 — A mobile user gets a finished product on every screen (P1).**
As a user on 320/360/375/390/430/768 widths I see clear hierarchy and CTAs, real
loading/empty/error/success/offline/retry states, safe-area-aware sticky elements that
never hide behind the bottom nav, reachable touch targets, no overflow, sane back
behavior, native-feeling transitions, and honest trust/payment/error copy.
*Acceptance:* no dead buttons, no fake stock/success/premium claims, no raw backend
errors, no sticky-price duplication; dark and RTL respected.

**US12 — The owner receives one converged, green release lineage (P0).**
As the owner I get a single lineage that preserves Lovable's newest security fixes,
integrates the true remote tip, reconciles the uncommitted rejoin work, passes every
gate, and lands on `main` without a force-push, with `LOCAL_MAIN_SHA == REMOTE_MAIN_SHA`
and Lovable's reported commit and the production domain verified separately.
*Acceptance:* all final release gates green or explicitly externally blocked with
evidence; no force-push anywhere in the lineage.

---

## 4. Functional requirements

### Money truth
- **FR-001** The store journey works screen-to-screen: home, real products, search, filters, categories, wishlist, PDP, images/video, variant/size/quantity, availability, member pricing, cart, promo, shipping, checkout, HitPay, webhook, success/pending/failed, orders, admin order, refund, restock. Existing checkout and payment infrastructure MUST be used, never recreated.
- **FR-002** Payment success is derived only from durable server/webhook truth. Iframe state, return URLs and optimistic client state are never success evidence.
- **FR-003** Refund restock is atomic, exactly-once, ambiguity-safe and auditable, and the restock RPC is executable by service-role only — verified live after the owner migration.

### Membership
- **FR-004** Membership purchase, billing, webhook, activation, entitlement and reload persistence work for the canonical Free/Plus/Pro/Elite tiers; cancel/renewal/upgrade/downgrade behave truthfully where supported; store discount and sports perks apply exactly as advertised; unbuilt perks are COMING SOON or hidden.

### Sessions and attendance
- **FR-005** Session join/leave/rejoin satisfies: current-`gender` join (owner migration applied live), closed participant-guard rejoin conflict, idempotent duplicate join, kicked-cannot-rejoin, waitlist/capacity transitions, phone requirement, gender restriction, club/invite rules, private approval, and legitimate host/staff management.
- **FR-006** Attendance truth: `sessions.qr_token` is not selectable by `anon`/`authenticated` (verified live), `attended_at` is server-stamped through authorized stampers only, and XP is awarded only on verified attendance — paid boosts remain additive and only after confirmed payment.

### Communications
- **FR-007** Notifications: token registration/rotation/invalid-token cleanup, in-app and device push (each proven separately), host join and waitlist notifications, club/chat notifications, preference filtering, quiet hours, dedupe, and notification-open navigation. The single-channel-per-user realtime hub invariant is preserved; no subscriber storm regresses.
- **FR-008** Email: enqueue → provider → send-state → retry → DLQ pipeline is reliable; the sender-domain rejection and idempotency-key reuse failures are closed; suppression/bounce handling is truthful; admin alerts fire on DLQ; QA sends never reach real customers.

### Competition
- **FR-009** Flex League journey proven end-to-end (register → challenge → accept → schedule → attendance → score → confirm/dispute → rating → history → ranking/division); rating-history authorization stays fail-closed for Free/Plus with truthful teaser/count.
- **FR-010** Team League journey proven on canonical `league_*` architecture (season → registration → captain authority → roster → payment if applicable → approval → fixtures → squad → score/events → MVP → standings → progression); obsolete team-identity scaffolding is not resurrected.
- **FR-011** Clubs/chat/tournament journeys proven: discover → join/request → roles → team creation → announcements → chat → mute/report/moderation → competitions → rankings; tournament registration → entry → bracket → result → dispute → advance → standings.

### Monetization and Deen
- **FR-012** AdSense per Spec 010: eligibility, consent, placement, CLS/layout, mobile and member behavior verified; no duplicate units; no ad overlap with gameplay, checkout or spiritual content; production config readiness documented without activation.
- **FR-013** Deen surfaces (salah, duas, Quran, tasbih) carry no monetization, no manipulative UI, and preserve privacy of worship data.

### Experience
- **FR-014** Every major journey meets the mobile finishing bar at 320/360/375/390/430/768: hierarchy, CTA clarity, loading/empty/error/success/offline/retry states, safe areas, keyboard, sticky elements, bottom nav, light/dark, RTL, touch targets, overflow, back behavior, native-feeling transitions, error/trust/payment copy — with zero dead buttons, zero fake stock/success/premium claims, zero raw backend errors.

### Convergence
- **FR-015** One release lineage: true remote tip fetched and integrated, uncommitted rejoin work reconciled deliberately, branch sprawl ended, all final gates green, `main` updated without force, and `LOCAL_MAIN_SHA == REMOTE_MAIN_SHA` verified — with Lovable's reported commit and the custom production domain each verified separately afterward.

---

## 5. Success criteria

- **SC-001** Live join matrix (new join, duplicate join, leave, rejoin, waitlist, capacity transition, kicked-cannot-rejoin, host/staff management) passes 8/8 against the live database after the owner migration.
- **SC-002** A fresh sandbox purchase reaches `paid` only through the webhook path; a replayed webhook does not double-apply; a forged or mismatched webhook is rejected.
- **SC-003** Live privilege probes show `authenticated` EXECUTE on `restock_order_items` = false and anon/authenticated SELECT on `sessions.qr_token` = false; restock replay restores inventory exactly once in test.
- **SC-004** In-app notification and device push are each observed with independent evidence, or the device-push half is marked EXTERNAL-BLOCKED with the physical-device gate named.
- **SC-005** Three transactional email classes deliver to a test inbox; retry produces zero duplicates; a DLQ entry raises an admin alert; zero sends to real customers during QA.
- **SC-006** Gates on the final tree: `tsc` 0 errors, full unit 0 failures, production build exit 0, `qa:commerce:precheck` green, `git diff --check` clean, RLS/security regressions green, payment suites green.
- **SC-007** The screen-by-screen UX audit across the six widths ends with zero open P0/P1 findings.
- **SC-008** `LOCAL_MAIN_SHA == REMOTE_MAIN_SHA` after a no-force merge, and Lovable's reported commit plus production `version.json` are verified as two separate claims.
- **SC-009** A trust sweep (grep + DOM) finds zero fake stock, fake success, or premium claims for unbuilt functionality.
- **SC-010** Every FR in this spec maps to at least one task with named proof; `/speckit.analyze` reports clean before implementation begins.

---

## 6. Edge cases

- Webhook arrives before the checkout return, twice, out of order, or with a valid
  signature but mismatched amount/reference.
- Payment abandoned at the HitPay page; pending for hours; failed after authorization.
- Leave→rejoin while the session is at capacity, while waitlisted, while kicked, and
  while the host manages the roster concurrently.
- Refund attempted twice, on a partially-restocked order, or while the RPC rejects or
  resolves with a Supabase `{ error }` payload.
- FCM token rotated mid-session, invalidated server-side, or registered on two devices
  with different quiet-hour preferences.
- Email idempotency key reused after a provider timeout; provider rejects the sender
  domain; DLQ grows while admins are offline.
- Free/Plus user deep-links into full rating history; tier unresolved at request time.
- Guest vs member pricing on the same PDP; promo on a member-discounted cart; shipping
  change after quote snapshot.
- 320px with bottom nav, sticky price bar and keyboard open simultaneously; RTL at 320.
- Offline mid-checkout, mid-join and mid-chat; recovery must not double-apply anything.

---

## 7. Clarifications resolved from evidence (no owner question needed)

| Question | Resolution | Evidence |
|---|---|---|
| Does checkout/payment need rebuilding? | **No.** Payment infrastructure is live; repair and prove, never recreate. | 9 paid orders + 6 HitPay payment rows live |
| Is FCM registration dead? | **No — stale evidence.** Tokens exist live; lifecycle must be verified, not rebuilt. | live DB token rows (pointer 2026-09-15) |
| Is the leave→rejoin conflict fixed? | **No — open P0 until proven.** An uncommitted migration + test exist in the worktree; reconcile deliberately (T002/T021). | `git status` this session |
| Does a suitable umbrella spec already exist? | **No.** 007 is a launch-readiness programme with its own scope; 011 is store-cutover only. This spec is the single umbrella. | `specs/SPEC-REGISTRY.md` |
| May agents message the Lovable agent? | **No.** Explicit per-request owner authorization required; file-based bus only. | `AGENTS.md` |

## 8. Owner decisions and gates (material to money, permissions, destructive data, religious/product law, or live behavior)

- **OG-1** Apply the ordered SQL gates in the Lovable SQL Editor: `20260914040000` restock least-privilege → `20260914090000` attendance-verified-XP DRAFT (deliberate review) → `20260914200000` QR column revoke → `20260914210000` attended-at server boundary → `20260915100000` join current-gender repair → the reconciled rejoin migration from T002, each with its postcheck. `20260914163500` stays excluded until T046 proves effect.
- **OG-2** Provide HitPay **sandbox** credentials for the credentialed sandbox runbook. Live cutover stays NO.
- **OG-3** Provide a physical device (or owner-run steps) for the OUT_OF_APP_DEVICE_PUSH half of SC-004.
- **OG-4** Authorize Lovable Publish. Nothing in this spec publishes.
- **OG-5** Authorize live real-money HitPay. Nothing in this spec enables it.
- **OG-6** Use the documented credentialed Git path for this machine (wincred helper +
  cleared proxy vars — recipe in `tasks.md` T001, push-verified 2026-09-15). Escalate
  to the owner only if that recipe fails; the GitHub connector 404s this repo.
- **OG-7** TestSprite credential-file EPERM and a deployed target remain external; browser journeys must otherwise run locally.

## 9. Assumptions

- The implementer works in the `ilwir-final-0915` worktree line (or its integrated
  successor), never in the unrelated bare/local repo at `D:\app\ilwirsports2` root.
- Existing focused suites named in `docs/ai/RELEASE_POINTER.md` (join 81, refund 41,
  rating-history 11, session-notifications 31, club/chat 85) are the baseline; their
  counts are re-verified, not trusted.
- Live DB probes stay read-only for agents; all production SQL is owner-applied.
- The live payment/membership data is real customer data: probes select aggregates and
  never print PII, secrets or banking values.

## 10. Out of scope (explicit non-goals)

No redesign of the visual system; no new tiers; no changes to Deen content; no native
app store submission; no marketing work; no live payments; no publish; no force-push;
no rewriting of Specs 001–011; no duplicate architectures.

## 11. Phase B evidence corrections (2026-09-15, implementation pass)

Four claims inherited from `docs/ai/RELEASE_POINTER.md` did **not** survive direct live
inspection. They are corrected here, at the artifact, not silently.

| Inherited claim | Live evidence (2026-09-15) | Corrected status |
|---|---|---|
| Remote branch tip unknown / behind local | `ls-remote` = `83c8c14c5` = local HEAD; `origin/main` = `de22a85c0`; 0 behind / 106 ahead | **RESOLVED — no integration needed** |
| `authenticated` can EXECUTE `restock_order_items` | `has_function_privilege('authenticated', …) = false`; `service_role = true` | **FIXED LIVE** |
| `anon`/`authenticated` can SELECT `sessions.qr_token` | both `has_column_privilege(…,'SELECT') = false` | **FIXED LIVE** |
| Live `join_session` still reads `gender_restriction` | `position('gender_restriction' …) = 0`; `_gender`/`_profile_gender` locals | **FIXED LIVE** |
| Leave→rejoin guard conflict open | guard already contains the `left → joined/waitlist` branch gated by `ilwir.join_authorized` + `OLD.user_id = actor` | **FIXED LIVE** (behavioral matrix still unproven) |
| XP trigger awards on bare `attended` | `xp_on_participant_change` has no `attended_at` reference and branches on `status='attended'` | **STILL OPEN — the one true live P0** |

**Method correction (binding on future passes):** the six repo migration file ids never
appear in `supabase_migrations.schema_migrations`; the versions actually recorded since
09-14 are `20260914093805`, `20260914114611`, `20260914114939`, `20260915063516`,
`20260915063958`. **A repo filename timestamp is not proof of (non-)application.** Live
truth must be read from the object itself (function body, privilege, trigger).

### Revised owner SQL order (OG-1)

1. `supabase/drafts/pending-owner-review/20260914090000_attendance_verified_xp.DRAFT.sql`
   — deliberate review; closes the one remaining live XP P0 (T024).
2. `20260914210000_attended_at_server_stamp_boundary.sql` — attended_at server boundary
   (T024 second half).
3. `20260915120000_join_session_guarded_rejoin.sql` — repo-side encoding of a fix
   already live; idempotent no-op when present, fails loud on contract drift (T002).
4. `20260914163500_flex_match_attendance_participation_check.sql` — still excluded until
   T046 proves its effect with a real fixture.

OG-6 (Git credentials) is **closed**: the wincred fetch recipe works and is recorded in
T001. OG-2, OG-3, OG-4, OG-5, OG-7 remain open.
