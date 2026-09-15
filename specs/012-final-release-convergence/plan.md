# Plan 012 — Final Release Convergence

**Date:** 2026-09-15 · **Spec:** [`spec.md`](spec.md) · **Tasks:** [`tasks.md`](tasks.md)
**Nature:** brownfield release convergence. Preserve the existing TanStack Start +
React + Supabase + Cloudflare + Capacitor + Lovable architecture. Inspect the owning
boundary first; smallest evidence-backed change; never invent a duplicate system.

---

## 1. Technical context

- **Worktree of record:** `D:\app\ilwirsports2\_codex_work\ilwir-final-0915` (branch
  `ilwir-final-0915`, HEAD `83c8c14c5`, contains prompt near-start `83c8c14c` and
  pointer-claimed `9a0b3bf`; contains `origin/main` `9600f8976` → 0 behind).
- **Remote truth gap:** cached `origin/codex/commerce-kernel-convergence` = `343b5884d`
  (behind local HEAD); this shell has no GitHub credentials (`ls-remote` fails) and the
  GitHub connector 404s this repo. **First implementation action is a credentialed
  fetch.** Never assume a SHA has not moved.
- **Dirty tree (reconcile, do not stomp):** untracked
  `supabase/migrations/20260915120000_join_session_guarded_rejoin.sql`; modified
  `src/test/join-session-current-schema-regression.test.ts`; modified
  `public/sport-hub-qa-history.json`, `public/sport-hub-qa-report.json`,
  `reports/sport-hub-qa.json`.
- **Live project:** Lovable `30f83fcd-12f5-4c50-9ee3-df47d5332543`, published,
  `latest_commit_sha de22a85c`, DB enabled; live store 12 products / 4 live / 59 orders
  / 9 paid (fresh probe 2026-09-15).
- **Live P0s (owner-gated SQL, pointer 2026-09-15):** `join_session` reads retired
  `gender_restriction`; `authenticated` holds EXECUTE on `restock_order_items`;
  anon/authenticated can SELECT `sessions.qr_token`; XP trigger fires on `attended`
  without `attended_at`; six migrations unapplied.
- **Toolchain:** Node 22 (managed), `npm run build` (8 GB heap), `npm run typecheck`,
  `npx vitest run --project unit`, `npm run qa:commerce:precheck`,
  `npm run test:rls-regression`, `npm run e2e:seven-tabs`, Playwright chromium.
- **Host constraints:** pagefile-limited commit (~40 GB ceiling observed 2026-09-14);
  run heavy gates sequentially, never full suite in parallel with the build.

## 2. Constitution check

| Principle | Plan compliance |
|---|---|
| I Git ≠ Live | Every task names which claim it proves (source / deployed / database / browser / payment / notification). Owner publish stays OG-4. |
| II One pricing formula | Money tasks consume `calculateCommerceQuote()` snapshot; no inline repricing; legacy totals untouched. |
| III RLS + column grants | All privilege changes are forward-only owner migrations with postchecks; client reads never widened to revoked columns. |
| IV Six independent claims | Tasks require the specific evidence class; green unit tests never stand in for live proof. |
| V Fail closed, no fabrication | Unbuilt perks/journeys read COMING SOON or hidden; trust sweep SC-009. |
| VI Owner-gated actions | OG-1 SQL, OG-2 sandbox creds, OG-3 device, OG-4 publish, OG-5 live money, OG-6 git creds, OG-7 TestSprite. |
| Worship free/private | FR-013 + Deen audit T052; no monetization on worship surfaces. |
| QR-backed attendance | FR-006 + T023/T024; host alone never validates. |
| HitPay sandbox | FR-002 + T012; live cutover stays NO (OG-5). |
| Mobile-first accessible | FR-014 + T060–T064; 375 first-class, reduced-motion safe. |
| No force-push | FR-015 + T073/T074; merges only. |
| Honest reporting | T076 final template with mandatory NOT DONE. |

No violations requiring justification.

## 3. Research decisions (Phase 0, resolved)

1. **Umbrella vs reuse.** No existing spec is an umbrella (007 = launch programme,
   011 = store cutover). Decision: create this 012 umbrella; reference, never duplicate.
2. **Rebuild vs repair (payments, FCM, email).** All three have live or source
   infrastructure. Decision: repair-and-prove; recreation is a defect.
3. **Rejoin conflict.** Open P0. Uncommitted migration `20260915120000` exists;
   decision: reconcile it deliberately (review → complete or revert with reason), never
   silently keep or silently discard.
4. **Migration `20260914163500`.** Effect unverified without a real fixture. Decision:
   excluded from OG-1 order; T046 builds a fixture and decides include/exclude on
   evidence.
5. **Lovable editor at `de22a85c` while `main` is `9600f8976`.** Editor sync is an
   owner-visible state, not a code defect. Decision: record in the truth matrix; do not
   chase it with code.
6. **Superseded join draft and forbidden team-identity migration** stay excluded
   (pointer); team league work uses canonical `league_*` only.

## 4. Architecture boundaries to preserve

- Commerce kernel: quote snapshot → payment attempt → webhook → order state machine →
  restock RPC (service-role). Admin surfaces consume the same truth.
- Membership: billing intent → webhook → entitlement; canonical tiers Free/Plus/Pro/
  Elite; gates resolve server-side.
- Sessions: `join_session(uuid)` RPC with kicked/idempotency/join-lock/invite/approval/
  capacity gates; QR stampers own `attended_at`; XP trigger consumes verified truth.
- Notifications: one deterministic `user-notif-hub:{uid}` channel (ref-counted hub),
  `enqueue_notification` ladder with dedupe keys; FCM fanout best-effort — never flips
  a committed domain result.
- Email: enqueue → provider → state → retry → DLQ; idempotency keys; suppression.
- Realtime: no new per-card/per-mount channels; chat/DM channels stay their own domain.
- MCP: 65-tool registry; admin reads via service-role MCP, writes only through
  confirmation tools.
- Ads: `AdSlot` sentinel guard (`isRealSlot` rejects placeholders) stays; exclusion
  zones for gameplay/checkout/Deen.

## 5. Execution strategy (phases map to tasks.md)

| Phase | Content | Exit |
|---|---|---|
| 0 Baseline truth | T001–T006: credentialed fetch + integrate remote tip; reconcile dirty tree; refresh CURRENT-TRUTH matrix; deployed-build check; baseline gates | clean tree, current matrix, gates green |
| 1 Money | T010–T019: store journey, checkout/HitPay sandbox, webhook idempotency, orders, refund/restock + privilege, membership lifecycle | SC-002/003 evidence |
| 2 Sessions | T020–T025: owner SQL postchecks, join/leave/rejoin matrix, QR + attended-at + XP, session notifications | SC-001 evidence |
| 3 Comms | T030–T037: FCM lifecycle, in-app vs device push, navigation, email pipeline repair, preferences | SC-004/005 evidence |
| 4 Competition | T040–T047: Flex, rating gating, canonical team-league audit + journey, clubs/chat, tournament, fixture for 20260914163500 | journeys proven |
| 5 Monetization/Deen | T050–T053: Spec 010 verification, exclusion zones, Deen audit, ads readiness doc | FR-012/013 |
| 6 Experience | T060–T064: six-width audit, defect fixes, copy/trust, a11y/RTL/dark, transitions | SC-007/009 |
| 7 Release | T070–T076: full gates, payment suites, browser journeys, main integration, no-force merge, SHA + Lovable + domain verification, final report | SC-006/008 |

Phases 1–6 may interleave only where tasks carry [P] and file ownership does not
overlap. Phase 0 is strictly first; Phase 7 is strictly last. After each bounded group:
focused tests → `git diff --check` → commit → push recovery checkpoint. Then
`/speckit.converge`; appended tasks loop through implement → verify → converge until
clean or a true owner/external gate remains.

## 6. Risk register

| Risk | Mitigation |
|---|---|
| Remote moved between Phase A and implement | T001 fetches first; all later SHAs derive from that fetch |
| Dirty rejoin work conflicts with remote tip | T002 reviews before T001 integrates; commit-or-revert recorded |
| Owner SQL delayed | Phase 2 live-matrix tasks marked OWNER-GATED; source proofs proceed; final report names the gate |
| Sandbox creds absent | T012 falls back to contract-level + existing payment-row evidence; OG-2 named |
| Device push unprovable | T032 marked EXTERNAL-BLOCKED with OG-3; unit/contract evidence still required |
| Memory pressure kills build | sequential gates; 8 GB heap already in `npm run build`; close heavy processes first |
| Lovable editor behind main | record only; no code chase; OG-4 publish is the resolution |

## 7. What this plan deliberately does NOT do

No re-planning of Specs 001–011. No checkout/FCM/email rebuilds. No live payments. No
publish. No force-push. No Lovable-agent messages. No production SQL from any agent.
No new realtime channels. No new pricing paths. No premium claims for unbuilt work.
