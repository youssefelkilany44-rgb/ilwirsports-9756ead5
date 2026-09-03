# Agent 3 audit of adjacent-lane proof claims

Scope: read-only audit of claims presented as `proven`/`PASS`; no product files were changed. A claim is not runtime proof when its evidence is a unit test, localStorage assertion, source contract, or local-head observation rather than a live request reaching the deployed code under test.

| Owner lane | File:line | Claim | Finding | Required owner follow-up |
|---|---|---|---|---|
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/guest-store-journey.md:18` | Guest wishlist is `proven` from `wishlist-button-guest-journey.test.tsx` plus `localStorage.getItem(...)` | FALSE POSITIVE risk: the cited assertion is a component/unit test and storage inspection; it does not prove the published click path or persistence through the deployed app | Re-run the click, input, submit, reload path against the published SHA and capture DOM plus network evidence |
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/guest-store-journey.md:20` | Variant selection is `proven` via unit tests | NOT RUNTIME PROOF: source-contract evidence cannot establish the live PDP/cart request path | Owner must capture live selected variant and resulting cart line via browser/API observation |
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/guest-store-journey.md:21-23` | Guest checkout, HitPay sandbox and success receipt are `proven` | UNDER-EVIDENCED: the rows cite rendering/sandbox/database assertions, but do not provide a complete live click trace, exact URL transitions, request status and receipt DOM measurement | Re-run as a single disposable sandbox journey; preserve trace and response evidence |
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/club-tabs.md:24` | Cover fallback row is `proven` | CONTRADICTORY: the same row says deployed image was not rendered and cites local unit test line 80; this is local-head/source proof, not deployed proof | Downgrade to unverified until the published target renders and exercises the fallback |
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/club-tabs.md:26` | Owner action tiers are `proven` | NOT RUNTIME PROOF: React Testing Library `getByRole` assertions exercise a test render, not the deployed owner/admin route | Capture a real authenticated route with disposable credentials or label local-only |
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/club-creation.md:14-24` | Eleven-step club creation flow is `proven` | UNDER-EVIDENCED: the rows rely on sessionStorage/client state/unit tests for most steps; this does not prove the published multi-step persistence and submit path | Run the complete browser flow against the published target and record every transition |
| A1 customer | `D:/app/ilwirsports2/_codex_work/ilwir-a1-customer/evidence/mobile-rtl-a11y-375px.md:14-20` | Store/cart/club rows are `proven` | MEASUREMENT GAP: summary dimensions and assertions omit exact element `getBoundingClientRect()` evidence and computed contrast; screenshot/summary-level proof is insufficient for this audit | Attach element-level measurements per finding |
| A2 admin | `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/specs/store-launch-readiness/spec.md:29-30` | Catalog/PDP are `PASS (live)` | CLAIM QUALIFICATION REQUIRED: the spec cites a prior live TestSprite/probe date but does not bind the result to the requested deployed SHA in this task | Revalidate at `fb4abd437`; retain observed `/version.json` and run IDs |
| A2 admin | `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/specs/store-launch-readiness/spec.md:34` | Member discount is `PASS (live)` from migration verification | NOT SUFFICIENT FOR UI/END-TO-END PROOF: migration/server verification does not prove authenticated checkout display and enforcement through the published browser path | Add live authenticated checkout evidence or qualify as backend-only |
| A2 admin | `D:/app/ilwirsports2/_codex_work/ilwir-a2-admin/specs/store-launch-readiness/spec.md:42` | SEO is `PASS (live) infra` | PARTIAL: the same row explicitly says operational GSC/article work is a GAP; do not treat the row as full launch proof | Split infrastructure probe from outstanding operational evidence |

The audit found no basis to call the explicitly marked A2 `unverified` rows proven. This report flags only overclaims or claims whose evidence type does not reach the code under test.

NOT DONE: adjacent-lane claims were not modified; production SHA requested by the task was not the SHA returned by the live target.

---

## Addendum — second A3 pass (2026-09-03 08:5x, this worktree, measured rows in evidence-a3/raw/)

The first pass above was found already present in this worktree (untracked, written 07:41–07:49).
This addendum adds what it did not cover. Three of its MDs (seven-tab-sweep.md,
seven-tab-console-network.md, visual-a11y-pass.md) were regenerated from this pass's run rows;
its T067 contrast verdict (BLOCKED) is now UNBLOCKED by 21 measured route rows.

### New findings

| Lane | File:line | Claim | Finding | Follow-up |
|---|---|---|---|---|
| A1+A2 | evidence/mobile-rtl-a11y-375px.md (both worktrees) | Two lanes present the same audit | Byte-identical file (SHA-256 equal) — one measurement cited as two lanes' proof | Count it once |
| A1 | evidence/mobile-rtl-a11y-375px.md | /store 375px LTR: "1 H1" | DISCREPANCY: measured h1=2 on /store (375/RTL/desktop) with both h1 visible; also h1=2 on Sessions/Chats/Clubs/Deen/Profile | Manual heading check; their blanket "H1 -> H2 -> H3 valid" does not hold everywhere |
| A1 | evidence/mobile-rtl-a11y-375px.md | "Touch targets >= 40px" (blanket) | OVERREACH: /sessions 375px measured 2 targets at 163x18px ("My Sessions", "Nearby Sessions" chips); other gated tabs similar | Fix chips or scope the claim |
| TestSprite | run dd371ce2 (test 3b806ab2 "Guest funnel: store to cart") | failed = product defect | FALSE POSITIVE: reproduced the failure, but the bundle's own root cause shows the test searches "ILWIR Home Kit" while the catalog product is "ILWIR Obsidian Energy" (renamed 2026-08-19). Stale test data, not a product bug | Update the test's product expectation |
| TestSprite | run f328634a (test 058e3dd4 "Authed member buy") | failed status in list | NOT REPRODUCED: rerun passed 16/16 (2 credits). Prior failure cleared | None |
| Production | /version.json | Brief claims deployed = fb4abd437 | MEASURED: 2a84ec89c early in this session, ca24b534b later — production REPUBLISHED mid-verification; fb4abd437 never observed. Every evidence row names the SHA measured at run time | Owner confirms which SHA is intended |
| Production | /profile, any session | — | REPRODUCED x3: React #418 hydration mismatch (args[]=HTML) on /profile signed-in and forged-session rows; page recovers (2482 chars) but the console error is real | Owner triage of profile shell hydration |
| Production | cold contexts, offline reload | — | REPRODUCED x4: offline reload renders body 0 chars — no offline shell for first-visit users | PWA offline fallback or scoped claim |
| Production | gated tabs, anon cold-load | — | INTERMITTENT: blank first paint captured in parallel runs (screenshot test-failed-1.png), passes isolated; matches the known blank-screen incident class | OWNER-VISUAL-CHECK |

### Credit accounting
- Balance at start of this pass: 332.8 (334.8 − 2 from the first pass's run 36c1fc2e)
- This pass: 2 runs × 2 credits = 4 (runs dd371ce2, f328634a)
- Balance after: **328.8** (verified via \	estsprite usage\)
