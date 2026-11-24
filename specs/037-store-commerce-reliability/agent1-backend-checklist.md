# Spec 037 — Agent 1/5 backend-owned checklist
**Scope:** 037-A13, A14, A17, business-rule A15, quote/checkout/shipping/promo/inventory/fulfilment. **Coordinator:** Agent 5 owns canonical task/annotation register. **Branch:** `fix/037-agent1-money-foundation-20261123`; isolated worktree `D:/app/ilwirsports2/_codex_work/spec037-agent1-money-foundation`.

## Source and release truth at R0 (23 Nov 2026, revalidate every checkout)
- Origin `main ceac735c9b2e71570bc150f8ac19d5258a59cde2`; PR #175 `f86b21d5` cart; #176 `b709f70a` money; #178 `729d9879` stacked atomic; #179 `c3e3875d` MCP labeling. All four currently **open draft, unmerged**. PR #177 stores 19 owner annotations but is not canonical until Coordinator merges.
- Agent 1 source branch based on #178, so includes #176 + #178 as **candidate source**, not merged/live. PR #175 cart source/tests restored into Agent1 worktree; do not rewrite PR #179 MCP tool adapter (Agent 4 owns it).
- No PGlite fixture is target PostgreSQL multi-session evidence; no signed sandbox HitPay fixture is a successful external provider payment; no production DDL, mode toggle or stock writes authorized here.
- SOURCE-TEXT V4 reference loaded: `PROMPT_TEMPLATE_V4.md`, `UNIVERSAL_WORKER_PROMPT_V4.md`; installed `spec-specify/clarify/plan/tasks/analyze/implement/converge`, `postgres-patterns`, `engineering-payments-billing-engineer` skill instructions read. Shell cannot invoke slash commands directly; obey their phases in this branch and label actual execution explicitly.

## Phase checklist — SPECIFY
- [x] [SOURCE_INSPECTED] Owner A13/A14/A17/A15 and checkout scope; spec and 19-AID register read; no change to sessions
- [ ] [IMPLEMENTED] All live merchandise totals provider-captured, refunds and mixed orders accurately classified
- [ ] [IMPLEMENTED] Canonical quote parity across physical/digital/free/XP/preorder/variants/bundle/welcome/promo/shipping
- [ ] [IMPLEMENTED] Sandbox gateway/deferred webhook and manual review acceptance
- [ ] [IMPLEMENTED] Physical vs entitlement fulfillment and reservation correctness

## CLARIFY — resolved facts and unknowns
- [x] [DB_READ_ONLY] Store Overview `gross_cents` includes all statuses and sandbox; not captured GMV. PR #179 explicit labeling is Agent 4's MCP adapter.
- [x] [DB_READ_ONLY] Live order paid-state count is zero at R0; `payments` 21 sandbox `succeeded`, 65 `pending`, 1 WhatsApp `pending_review`; no legitimate live charge acceptance.
- [x] [SOURCE_INSPECTED] #178 SQL uses one STABLE read-only statement but excludes payment/refund evidence; raw `isLiveOrder` treats legacy null as live. Need authoritative captured check and clear unclassified classification.
- [ ] [BLOCKED] Actual owner-approved live inventory reconciliation for 30 Obsidian variants; recorded live stock 0.
- [ ] [BLOCKED] Owner permission for production schema installation and any gateway mode/charge/refund actions.

## PLAN — dependency and anti-patterns
1. Financial report: read `orders`, `order_items`, `order_entitlements`, `payments` and `refund_requests` in **one** database statement and classify before report, never combine separate parent/child GETs. Fail closed if evidence conflicts.
2. Quote/cart: reuse candidate PR #175; preserve `resolveCommerceQuote`, `resolveProductCapabilities`, membership/promo/welcome ordering; never assume missing shipping means RM0.
3. Sandbox tests: signed fixtures + mode-specific secret resolver, replay/CAS paid transition, cross-rail direct-call rejection; never change live owner mode.
4. Fulfillment: actual merchandise quantity/stock reserve versus `order_entitlements` (Flex #62128B1B read-only historical); no parcel actions for entitlement-only/mixed unresolved.
5. Independent review, focused tests, protected repo gate, draft branch PR. Admin/Agent4 MCP tool adapters are separate.

## TASKS (each row stage independent)
| ID | Work | Reproduced/confirmed | Code | Tests | Independent review | Draft PR | Deploy | Live accepted |
|---|---|---|---|---|---|---|---|---|
| A1-01 | Integrate and verify PR #175 fail-closed cart/shipping/bundle/welcome preview | [x] | [x] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-02 | Fix #178 SQL finance snapshot completeness/concurrent-receipt defects | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-03 | Captured/sandbox/legacy/null and refund classification; reconcile Admin/MCP totals | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-04 | Checkout variants/digital/free/XP/preorder/bundles/membership/codes/gifts parity | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-05 | HitPay sandbox signed webhook, fail/replay/redirect/retry and provider refund cases | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-06 | Domain payment rails direct-call deny and owner vault mode isolation | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-07 | Concurrent stock, fulfilment/idempotency, Entitlement-only Flex safeguard | [x] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| A1-08 | External data/role/PG concurrency and exact deployment/live browser receipts | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

## ANALYZE — source negative controls / known contradictions
- Order status `paid` and `payment_mode != sandbox` do not prove provider-confirmed capture; existing #178 `revenue_cents` wording remains unsafe until reconciled.
- PostgREST nested clipping and separate HEAD counts were reproduced in #176; one statement avoids that read race but cannot fix a writer that commits invalid paid state.
- An all-status `gross_cents` overview value must not be treated as captured revenue (Agent 4 PR #179).
- Shared `orders` includes session/competition entitlements; no destructive classification rewrite.
- Cross-currency or mixed gross/line-value reporting requires separate units/discount allocation, never inferred from line value.
- Live HitPay mode badge is configuration only; source and vault readiness are not signed settlement proof.

## IMPLEMENT / CONVERGE / SKILLS TABLE
- [ ] Complete agreed source code slices, red-green tests and independent review.
- [ ] Full repo protected gate exit `PRE-PUSH GUARD: OK`; no local production build.
- [ ] Draft PR with exact source SHA, tests, negative controls, target SQL/PG permissions and rollback gates.
- [ ] Coordinator verifies merge, Lovable production SHA, signed sandbox provider and browser before any LIVE_ACCEPTED.
- **Loaded skill instructions (read-file):** spec-specify, spec-clarify, spec-plan, spec-tasks, spec-analyze, spec-implement, spec-converge, postgres-patterns, engineering-payments-billing-engineer. **No slash-command execution claimed.**

## Revision R1 — tested implementation stages as of 2026-11-23 MYT
| Work | Requirement/defect | Code | Focused local tests | Independent finance/security | Draft PR | Integration deployed | LIVE_ACCEPTED |
|---|---|---|---|---|---|---|---|
| PR175 cart preview/shipping/first purchase + bundle | [x] | [x] | [x] (18/18 + 43/43 + 83/83) | [ ] | [ ] | [ ] | [ ] |
| PR176/#178 single SQL snapshot, capture/refund validation, classification | [x] | [x] source only | [x] (SQL 7/7, 17/17, existing 11/11, MCP 11/11) | [ ] first review blocking, re-review required | [ ] | [ ] | [ ] |
| HitPay webhook CAS retry/negative fulfilment fixture | [x] | [x] tests only; production untouched | [x] 18/18 | [ ] | [ ] | [ ] | [ ] |
| HitPay gateway + Domain Matrix baseline read-only review | [x] source inspected | [ ] end-to-end sandbox/provider | [x] 36/36 local | [ ] | [ ] | [ ] | [ ] |
| Physical inventory/entitlement-only/order classifications | [x] source inspected | [ ] production hardening pending concurrent DB test | [x] 83/83 quote/stock surface | [ ] | [ ] | [ ] | [ ] |
| Full TypeScript compile + protected push | [x] rule confirmed | [ ] | [ ] resource contention | [ ] | [ ] | [ ] | [ ] |
| Real target 2-session PostgreSQL, provider reconciliation and browser | [x] requirement confirmed | [ ] owner environment/approval | [ ] | [ ] | [ ] | [ ] | [ ] |

No `LIVE_ACCEPTED`/deployed mark is justified. PGlite SQL verification is non-concurrent and local. PR reviews and full TS gate are pending. Migration not installed. Shared canonical `tasks.md` stays Agent5-owned.

## R2 tracked gates (2026-11-23 MYT)
- [x] Orphan refund on mixed merchandise/entitlement reproduced RED then fixed GREEN.
- [x] Cross-period duplicate payment/refund reference normalizer aligned SQL/TS and tab-padded negative tests passed.
- [x] Actual live provider enum, service-role read grants, Flex entitlement-only and Obsidian all-zero inventory checked READ ONLY.
- [x] Authored guarded disposable real PostgreSQL two-session fixture.
- [ ] Executed real multi-session concurrency fixture — **3 skipped**; no owner-approved local fixture available.
- [ ] Full protected guard `PRE-PUSH GUARD: OK` — previous attempt exited -1; rerun pending.
- [ ] Final independent source reviewer clears post-R5 code; prepare/push draft PR.
- [ ] Signed external HitPay sandbox, real provider payout/charge reconciliation and browser acceptance.
- [ ] Owner approvals for live gateway mode/charges/refunds, production SQL and physical stock adjustment.
No LIVE_ACCEPTED boxes may be checked by Agent1; Coordinator Agent5 owns canonical ledger.

## R3 exact milestone — PR #184 is DRAFT, not accepted
- [x] Draft PR created against main and initial Agent1 commit pushed to GitHub, **no merge**.
- [x] Independent sixth review P1 cross-order refund visibility reproduced with three RED tests and fixed GREEN (**48/48** targeted).
- [x] First full protected guard on initial pre-R3 source commit `fb721080` exit 0 / `PRE-PUSH GUARD: OK`.
- [ ] Re-run full TypeScript/guard on R3 final commit (prior OK is not final-code evidence).
- [ ] Seventh independent finance/security review clears R3 cross-order link and source boundaries.
- [ ] Real two-session PostgreSQL accepted (3 guarded fixture tests currently skipped) and explicit role-negative/target SQL ACL proven.
- [ ] External signed HitPay sandbox paid/failed/refund provider truth, reconciliation, approved migration/deployment/browser accepted.
- [ ] Every LIVE_ACCEPTED stage; only Coordinator Agent5 can check this with post-deployment evidence.

## R4 strict status — NOT live-accepted
- [x] P1 RLS refund-visibility risk reproduced RED in disposable PGlite and addressed in proposed source with `SET row_security=off`; GREEN negative fixture.
- [x] Actual production service_role SELECT/BYPASSRLS verified via read-only query; proposed function absent. **Not the same as testing the function installed.**
- [x] Earlier committed HEAD `57bdc345` full protected guard `PRE-PUSH GUARD: OK`; R4 changes require fresh same gate after commit.
- [ ] Real two-session disposable PostgreSQL concurrency acceptance (three tests skipped, target unavailable).
- [ ] External signed HitPay sandbox lifecycle, actual provider refund and payout reconciliation.
- [ ] Production migration target plan, approval, install and verification.
- [ ] Coordinator-reviewed merge, Lovable imported SHA, buyer/admin browser and live acceptance.

## R5 — actual native PostgreSQL 17.6 acceptance (2026-11-23 MYT)
- [x] Verified actual two-session PostgreSQL 17.6 concurrent settlement/read, refund/read, merchandise+entitlement/read, and cancellation+line removal (private test schema; **4 tests**).
- [x] Verified **exact proposed SQL migration** function/ACL under disposable database: anonymous/authenticated no EXECUTE; service_role successful; RLS-hidden refund fails closed; 5001-parent cap returns complete=false and empty rows (**3 tests**).
- [x] Native PostgreSQL test file **7/7 PASS, exit 0**, disposable instance stopped; no migration installed to production.
- [ ] Independent post-R5 finance/security reviewer verdict (failed initial broad review under Windows paging pressure; no pass claim).
- [ ] Fresh post-R5 protected push guard, commit, PR update, and coordinated Agent5 merge.
- [ ] Production Supabase migration grant/lock/rollback plan plus signed provider sandbox and buyer/admin live acceptance.

## R6 — payment rail and webhook source hardening
- [x] Mixed competition entitlement + merchandise rail misclassification reproduced RED and fixed with exact item-count check (A14/A15).
- [x] Missing/unverified merchandise classification on entitlement order fails closed; legitimate entitlement-only Flex remains supported.
- [x] Premature webhook buyer/admin confirmation before failed competition fulfilment reproduced RED; moved confirmation after RPC; negative controls protect admin/member/guest receipts.
- [x] Focused rail 17/17 PASS and combined 3-suite money/HitPay rail 61/61 PASS; initial four-suite 66/67 failure repaired.
- [ ] Protected guard and clean reviewed branch push on R6 source.
- [ ] Independent finance/security review, provider signed sandbox capture/refund and Agent5 deployment.
- [ ] GitHub Actions account/runner blockage confirmed/resolved by authorized owner billing inspection; do not bypass required CI or use arbitrary green statuses.

## R7 — implementation/test status; deploy acceptance remains independent
- [x] Revalidated isolated source clean base `c976547a5391581142e328649c9e98da746f2f72` and `main ceac735c9b2e71570bc150f8ac19d5258a59cde2`; reviewed PR#175/#176/#178/#179 and overlapping Agent3 PR#183.
- [x] Ran real SpecKit prerequisite script with explicit feature-directory override; read V4 and installed skill instructions (no fictitious slash invocation).
- [x] Superseded old #178 A17 migration; fixed historical custom-grantee function ACL retention with RED→GREEN PGlite and real PostgreSQL fixture; source only.
- [x] PGlite atomic migration 13/13 and native disposable PostgreSQL 17.6 7/7 PASS with two concurrent client sessions; no target financial migration installed.
- [x] Production read-only target function absent, migration versions 20261123130000 and 20261123233000 absent, table/RLS/service-role ACL and orders.payment_mode column permission verified.
- [x] Staff preview/live product capability, packaging and shipping parity + invalid atom rejection RED→GREEN; 33/33 cart/preview and 66/66 quote tests PASS.
- [x] Historical sandbox/free/abandoned A23 savings banner overstatement RED→GREEN; status and live-mode gate + authenticated projection, 28/28 focused tests PASS.
- [x] Financial refund/reconciliation regression focused 79/79 PASS; no external provider payout proven.
- [x] Agent3 gift migration reviewed and actionable P1 overlap/concurrent-claim/role concerns posted to Agent3 PR #183; Agent3 owns patch, Agent5 resolves source conflict.
- [ ] Independent full finance/security source review of R7 and migration target.
- [ ] Protected pre-push guard `PRE-PUSH GUARD: OK` for exact R7 change and nonforce branch push; GitHub SHA receipt.
- [ ] Owner approved target migration lock/rollback and actual service-role RPC/ACL verification, Agent5 merge/deploy.
- [ ] Real signed HitPay sandbox success/failed/pending/cancellation/replay/refund, credentials and settlement parity, no actual live charges.
- [ ] Genuine Agent3 gift concurrency stock cap/refund and Agent2/Admin live browser + Agent4 MCP adapter parity.
- [ ] Complete Spec037 A13/A14/A17/backend A15 LIVE_ACCEPTED and final customer journey end-to-end.

- [x] Agent3 A09 production enum status audited read-only, reproduced P0 `expired` invalid enum via SELECT-only PG 22P02; escalation posted PR183 and Agent5 issue23.
- [ ] Agent3 PR183 P0 enum migration repair, refused gift capability/stock P1 repair, native concurrent claim/per-user cap/stock/refund tests, independent approval BEFORE deployment.

- [x] Fresh R7 independent finance/security diff review *found P1* inherited delegated EXECUTE chain; verified RED `dependent privileges exist`, repaired `CASCADE`, and retested PGlite 13/13 + native PG17 two-session 7/7.
- [ ] Fresh review confirmation of post-P1 fix and full financial/provider threat model; exact production grants and migration install remain Agent5-only.

- [x] Independent follow-up reviewer P2 quoted `"PUBLIC"` role collides with grantee pseudo-OID 0; reproduced RED named_public_stale:true, fixed ACL iteration to test actual OID, and verified PGlite13/13 + native PostgreSQL7/7 (includes delegated roles).
- [ ] Full independent final review and owner authorized source/main merge; recent scoped findings repaired with native regression, not a blanket security approval.

## R8 evidence checklist (Agent5 alone edits canonical tasks.md)
- [x] Resumed clean PR184 head 34ee37c5, read actual repository/V4/SpecKit/install payment/security/db/testing skills.
- [x] Implemented A03 forward-only variant stock/reservation protection; PGlite migration 8/8, genuine native PostgreSQL17.6 two-session 6/6, both disposable and stopped.
- [x] Scoped independent reviewer found P1 global lock, NULL staff, missing snapshot arrays, audit predecessor race and P2 duplicate UUID, ACL grant drift. Fixed with negative tests; also reproduced RED historical required product_kind and repaired UPDATE-only.
- [x] Added 12 exact Free/Plus/Pro/Elite canonical quote examples, tested commerce-quote.test.ts 29/29; prior nine-file focused matrix 99/99 PASS.
- [x] HitPay/refund focused 70 PASS, 7 Docker tests SKIP, correctly NOT called signed provider acceptance.
- [x] Agent3 A09 original P0 enum/paid gift cap and P1 physical stock bypass independently found and escalated. New PR183 d3f28924 source fixes those branches and Agent3 reports native PG15/15; source-only recognition, A09 integration/staging remains unaccepted.
- [ ] Independent follow-up reviewer approval of final A03, protected guard, clean commit/push receipt.
- [ ] Agent2 secure staff rollback RPC, Agent3 gift migration/cap test, Agent4 MCP parity, Agent5 migration/merge/Lovable deployment, real signed sandbox HitPay 3DS/cancel/refund and browser acceptance.
- [ ] A13/A14/A15/A17 production LIVE_ACCEPTED. Remains NO-GO.

- [x] Independent R8 follow-up reviewer P2 ACL grant-race: added post-replacement ACL assertion in same transaction; genuine native PG17 client A precheck / client B grant / client A replacement explicitly revokes the racing grant, then its postcheck confirms no customer EXECUTE at commit. Final PG17 6/6, PGlite 8/8. All known scoped review findings now have source/test resolutions, not blanket production security approval.

## R9 branch-local acceptance
- [x] Resume exact clean PR184 head `9554b7b4...` and V4/AGENTS/SpecKit/skills.
- [x] Reproduced signed-in admin/server role mismatch against actual source and target PostgreSQL ACL; did NOT grant privileged rollback RPC to authenticated customers.
- [x] Implemented forward-only `20261124050000` service-role-only actor bridge and server-only verified TanStack caller.
- [x] PGlite bridge **5/5**, server caller **9/9**, actual native PG17.6 **7/7** including `SET LOCAL ROLE service_role`, forged JWT under `authenticated` SQL permission denied and JWT subject restoration; R8 A03 PGlite **8/8** with extended fixture. Tests run serially after combined Vitest workers produced an IPC channel closure due PC resource pressure.
- [x] Scoped independent Goldfish review found two P2 receipt bugs and actual-role test gap. Reproduced malformed receipt mutation rollback, normalized UUID before RPC/receipt, added actual PostgreSQL role/subject tests; all focused green. Full provider/database external acceptance still OPEN.
- [ ] Final protected repo guard tsc/migrations/diff review exit0 and independent final reviewed source commit/push to PR184; clean GitHub SHA and Agent5 receipts.
- [ ] Agent5 target DDL approved A17→A03→R9 with installed permissions/stock and actor audit receipts; A09 gift review/merge; Agent2 and Agent4 integration.
- [ ] Signed external HitPay sandbox success/fail/3DS/replay/partial refund, final receipt and Admin/MCP reconciliation, real browser guest/free/Plus/Pro/Elite/physical/digital/preorder/XP/membership/Flex/mixed; no live mode switch.
- [ ] A13/A14/A15/A17 backend LIVE_ACCEPTED. Source proof is not production acceptance.

- [x] Second independent Goldfish R9 scoped SQL/TypeScript diff review PASS for draft source; no verified P0/P1/P2. Identified weak uppercase test with numeric-only UUID, fixed with alphabetic valid UUID and reran helper9/9.
- [x] Fresh 95/95 canonical quote/checkout rail/webhook CAS/HitPay refund/merchandise reconciliation tests; A17 native PG17 7/7 and PGlite 13/13; A03 8/8 PGlite; R9 bridge5/5, native7/7, helper9/9 all with exit0. No signed external payment.
