# ILWIR SPORTS — Phase D test & publish report — 2026-09-30

**Verdict:** **PHASE D NOT ACCEPTED / REAL_SALES_READY: NO.** The owner reported publishing, but the deployed candidate still does not provide the brief's required identity proof: `version.json` reports `build:"unknown"`, and the visible Phase-C fallback printing selector is absent in a fresh 375px context. The loaded product JavaScript does contain the printing implementation, so the root cause is **UNVERIFIED** (exact publication/configuration readback requires authenticated Lovable access). All production-dependent journeys remain BLOCKED or NOT RUN and are not counted as passed.

This continuation did complete the explicitly requested **session-core source hardening** in an isolated GitHub clone. It discovered and repaired several source/SQL contract gaps, added the dedicated contract workflow and read-only live smoke, and validated them locally at source commit [`872677834565963acb160ee270cda669a1dc8b3a`](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/commit/872677834565963acb160ee270cda669a1dc8b3a). That commit was **fast-forward pushed to GitHub `main`** and read back through the GitHub API. It is **not** proof of Lovable Publish. The new database migration is **proposed only**; it was not applied to production.

## DID

1. Revalidated the public build gate in a newly created Chromium context at 375×812 with service workers blocked and zero active registrations.
2. Corrected the initial diagnosis: the live `ProductDetail` asset contains the required printing code; absence in rendered DOM alone cannot prove an old JavaScript build. Exact SHA/product configuration remains unverified.
3. Implemented the session-core source/SQL hardening requested by the brief:
   - public session detail no longer selects `payment_qr_url`; a verified host/joined/waitlisted viewer receives it through a server-only service-role lookup;
   - proposed migration revokes direct anon/authenticated access to both private session QR columns without granting later-added private columns;
   - proposed migration revokes direct authenticated participant `INSERT`, closing a self-insert path around `join_session` access/capacity logic;
   - waitlist promotion now counts `joined + attended`, locks the session, refuses cancelled/completed/expired/missing-end-time sessions, selects oldest candidate deterministically, and cannot overfill;
   - MCP and Ask ILWIR joins now call the canonical locked `join_session` RPC and preserve `waitlist` as a valid outcome;
   - Ask ILWIR's former direct leave write used invalid status `cancelled` and skipped promotion. It now fails closed and opens the canonical in-app leave path without claiming a mutation.
4. Added a single source contract, executable disposable PGlite role/SQL harness, behavior tests for both assistant entry points, a dedicated CI workflow, a production-targetable read-only live smoke, and the binding AGENTS rule.
5. Rebuilt a provisional owner-requirements ledger from available repository sources. It explicitly does not claim the inaccessible Windows draft/transcripts were reviewed.
6. Fast-forward pushed source commit `872677834` to GitHub `main` without force; checked the live version again afterward and it remained `unknown`.

## EVIDENCE

### Release identity and external state

| Check | Result | Status |
| --- | --- | --- |
| GitHub `main` after source push | `872677834565963acb160ee270cda669a1dc8b3a` (previously `9fc883a6571067e0a4a6f010b0e6b440e86da000`) | PASS — fast-forward GitHub only, **not deployment**. |
| Live `version.json` | `build:"unknown"`, branch `edit/edt-cb55f1f1-a10f-4288-b94f-b26a401890c4`, timestamp `1790764658` | **FAILED identity proof**. |
| Fresh Obsidian PDP fallback | “Choose a printing option” absent; old “CHOOSE YOUR KIT” visible | **FAILED fallback gate**. [375px screenshot](phase-d/obsidian-pdp-375-fresh.png) and [sanitized DOM/asset observation](phase-d/live-identity-observation.json). |
| Loaded ProductDetail asset | HTTP 200; includes prompt, `customer_input_schema`, Obsidian marker and unavailable copy | PASS as asset observation; does not prove current `main` or product config. |
| Lovable project and DB readback | Browser private/no access; connectors require login | BLOCKED — latest/published SHA, live product config, 17 migration rows and payment host not independently verified. |
| Recorded 17-file SQL evidence | Repository report lists 20260925120000 through 20260930102000 and post-apply checks | HISTORICAL EVIDENCE ONLY — [recorded apply report](SQL_APPLY_2026-09-30.md), not a fresh target readback. |
| HitPay environment | Brief and repository say SANDBOX | UNVERIFIED LIVE HOST — no checkout request was initiated after Gate 0. |
| GitHub Actions | [New Session Core Contract run `36715695258`](https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5/actions/runs/36715695258) failed with **zero executed steps** | BLOCKED — runner never tested the code; not an application-test failure or CI proof. |
| Enforceable required check | Branch-protection API returns 403 because private repo lacks the required GitHub plan feature | BLOCKED — workflow exists, but an enforceable merge gate is not proved. |

### Local hardening gates

| Gate | Result | Scope |
| --- | --- | --- |
| `verify-session-core-contract.cjs` | **PASS, 39 assertions** | Actual selected policy/grant/promotion SQL in disposable PGlite; reproduces pre-repair QR exposure, attended overfill, missing-end-time promotion and direct self-insert. Not live PostgreSQL17 proof. |
| Existing join lifecycle verifier | **PASS, 4 cases** | Compact/spaced predecessor anchor, denial/replay, unknown/unmarked rejection. |
| Focused Vitest matrix | **PASS, 96/96 across 11 files** | Source contract, MCP/Ask joins, QR access, join schema, occupancy, cancel/promotion, chat RLS, attendance authority/verification. |
| New behavior subset after formatting | **PASS, 20/20 across 3 files** | MCP and Ask ILWIR joined/waitlist/error/no-mutation outcomes plus source drift. |
| TypeScript | **PASS** after final source/test correction | Project `tsc --noEmit`; evidence captured before commit. |
| New-file lint | **PASS** | Live smoke, new contract/behavior tests and rewritten MCP join tool. Full legacy-file lint contains pre-existing `no-explicit-any` debt and is not claimed green. |
| Production build | **PASS** | Client, SSR and Nitro build; `5915`, `2154`, `5410` modules; 1m37s, 1m27s, 1m36s. Build-generated `public/version.json` was restored and not committed. |
| Playwright live smoke discovery | **PASS, 12 tests listed** | Compile/discovery only across four projects; production execution remains gated and is not counted as a live pass. |
| Migration SHA-256 | `1fec8a5c1fc803188039afc6df9319605e04782c273a1882763d98bb073b7d5e` | Exact proposed `20260930103000` file before commit. |

### Session hardening deliverables

| File / boundary | What changed |
| --- | --- |
| `src/test/session-core-contract.test.ts` | Pins create/join/edit/leave/cancel/QR/chat/RLS/projection/privacy/capacity contracts and forbids assistant direct participant writes. |
| `scripts/verify-session-core-contract.cjs` | Runs role-scoped host/participant/stranger/anon SQL on PGlite, including paid/unpaid/blocked/waitlisted chat, ACLs and negative controls. |
| `supabase/migrations/20260930103000_session_core_privacy_waitlist.sql` | Forward-only proposed privacy, direct-insert ACL and safe waitlist promotion migration. **Not production-applied.** |
| `.github/workflows/session-core-contract.yml` | Unconditional PR/main workflow; PGlite, lifecycle, focused regressions, and Docker PostgreSQL join-race subset. Required-merge enforcement remains blocked externally. |
| `e2e/session-core-live.spec.ts` | Explicit production URL opt-in, fresh context/service workers blocked, no mutations, QA fixture env only, screenshot + sanitized DOM/network attachments. |
| `AGENTS.md` | Adds mandatory session-core-contract rule for session/participant/join/check-in/QR changes. |
| Session server and assistant entry points | Caller-scoped payment QR, canonical RPC join/waitlist, direct-insert removal, safe leave handoff. |

## FAILED

| Severity | Defect / reproduction | Fix status | Retest |
| --- | --- | --- | --- |
| Release blocker | `version.json` cannot identify published `main`; required visible PDP printing fallback absent in fresh context | No speculative production/config mutation. Authenticated readback needed. | Still FAIL/BLOCKED. |
| P1 security/privacy | Earlier sessions column grant made `payment_qr_url` directly selectable on visible rows; handler selection also included it before actor check | `872677834` — source fixed + proposed forward migration + PGlite negative control | Local PASS; live unapplied/unverified. |
| P1 authority/capacity | Authenticated user could directly insert own participant row under historical policy/grant, bypassing join authorization/capacity | `872677834` — assistant direct inserts removed; proposed ACL revoke | Local pre/post PGlite PASS; live unapplied. |
| P1 capacity | Promotion counted only `joined`, not `attended`; could overfill and promoted missing-end-time sessions | `872677834` — proposed locked replacement counts both and fails closed | Local PGlite PASS; live unapplied. |
| P1 entry point | MCP and Ask ILWIR directly inserted/upserted participant rows; Ask used invalid `confirmed` status and could reject full sessions instead of waitlisting | `872677834` — both join routes use `join_session`; behavior tests added | PASS locally. |
| P1 lifecycle | Ask ILWIR leave wrote invalid `cancelled` and skipped waitlist promotion | `872677834` — non-mutating fail-closed app handoff | PASS locally; a dedicated leave RPC remains a future enhancement. |
| CI/release | GitHub runs show zero executed steps; required branch protection unavailable on current private-repo plan | Workflow added, no bypass claimed | BLOCKED externally. |

## ACCEPTANCE MATRIX

No row below counts source tests as production acceptance. “Run” means live browser/provider/DB execution meeting the brief's evidence bar.

| Area | Passed | Run | Required | Status / blocker |
| --- | ---: | ---: | ---: | --- |
| Store S01–S32 | 0 | 0 | 32 | BLOCKED by identity, schema and payment-host gates. |
| Membership surfaces (guest/Free/Plus/Pro/Elite) | 0 | 0 | 5 actor types + purchase/lifecycle cases | BLOCKED; no per-tier sandbox purchases or entitlement readbacks. |
| Team League full journey | 0 | 0 | Full organizer/captain/payment/control journey | BLOCKED; no live QA/provider mutation. |
| Flex League full journey | 0 | 0 | Full payment/match/QR/result journey | BLOCKED; requires two real phones for scan proof. |
| Sessions core live journeys | 0 | 0 | Create/edit/discover/join/waitlist/leave/access/QR/chat/recap/XP | BLOCKED; source hardening locally PASS, production DB/deploy/QA readback absent. |
| Clubs/tournaments/chat/Deen/profile/rewards/settings/admin/support/SEO | 0 | 0 | Finite route/control sweep | BLOCKED after Gate 0; no dead-control claims made. |
| Notification delivery | 0 | 0 | Enqueue/provider/inbox/device/click per event | BLOCKED; no physical device/provider/inbox evidence. |

### Store S01–S32 status

| IDs | Passed | Status |
| --- | ---: | --- |
| S01–S32 | 0/32 | All NOT RUN / BLOCKED. Full row-level requirements and next evidence are preserved in [the owner ledger](OWNER_REQUIREMENTS_LEDGER.md) and [finite checklist](../../specs/014-final-public-release-closure/evidence/store-release-execution-checklist.md). |

## UI/UX FINDINGS AT 375PX

| Screen | Finding | Evidence / status |
| --- | --- | --- |
| Obsidian PDP | Product title and the older “CHOOSE YOUR KIT” package chooser render. The required pre-package “Choose a printing option” prompt does not. | Screenshot/DOM captured in a fresh context. **FAIL for fallback identity**, not a full PDP UX pass. |
| Remaining customer/admin screens | Not exercised after the mandatory gate failed. | NOT DONE — no inferred geometry, hit-test, RTL, keyboard, 200% text or reduced-motion result. |

## BLOCKED

- Fresh Lovable read-only access: latest/published SHA, live product `customer_input_schema`, 17 migration history rows and HitPay sandbox checkout host.
- Production application of the new session migration: requires explicit owner review/approval of exact SQL and hash. It is not authorized merely by “continue.”
- GitHub merge-blocking enforcement: workflow exists but the private repo's plan does not expose classic branch protection; CI currently starts no steps.
- Windows worktree, draft ledger and owner transcripts: Manus Desktop operator is older than 0.6.0 and must be upgraded/reconnected. This task did not use or work around that desktop.
- Physical two-phone Flex QR and device notification display/click proof.
- Provider/inbox evidence and safe owned-QA payment/refund fixtures.

## NOT DONE

- No production SQL, no new migration-history row, no Lovable Publish action, no Lovable agent invocation, no credential/key change, no HitPay transaction/refund, no real-money switch.
- No S01–S32 case, membership purchase, Team/Flex full journey, session live mutation, notification delivery or whole-app tab/control sweep passed.
- The provisional ledger is not exhaustive against local-only transcripts.
- Known Phase C open items remain open: renewal grace, seeded unpaid-admin 2× XP boost, legacy membership cancel, one-retry admin push, staff reply customer email, store-manager refund proof, and standards findings STD-03/04/05/06/07/10.

## NEXT

1. **Upgrade Manus Desktop and reconnect** so the Windows draft ledger and owner transcripts can be read and the provisional owner ledger rebuilt exhaustively.
2. Authenticate read-only Lovable/project DB access; verify latest/published SHA, live input config, all 17 migrations and HitPay sandbox host. If publication is not current, owner publishes the reviewed commit; if it is current, repair the product configuration rather than repeatedly publishing.
3. Review the exact new migration `20260930103000_session_core_privacy_waitlist.sql` and SHA-256 above; obtain explicit owner approval before target application, then record preflight, apply, history row and post-readback.
4. GitHub `main` already includes source commit `872677834`; verify Lovable's synchronized source SHA separately, restore functioning GitHub Actions, and establish an enforceable required check through an available ruleset/plan. A local green run is not a substitute.
5. Rerun the mandatory gates and then the full owned-QA acceptance matrix in order: read-only Store/auth/admin smoke, personalization/geometry, checkout/payment, fulfil/refund, memberships, Team/Flex, sessions, other surfaces and complete notification chain.
6. Keep HitPay SANDBOX. A later production payment-mode change is a separate, consequential owner approval after every acceptance blocker closes.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
| --- | --- | --- |
| automation-and-scheduling | Loaded before working on API-integrated live/CI flows | Kept CI as deterministic per-PR execution, distinguished persistent/external gates, and prevented fake background acceptance. |
| workflow-composer | Loaded, then used bounded workflow orchestration for six independent session-boundary source reviews | Informed the unified contract coverage; no subagent code was merged blindly. |
| webdev-worklocally | Loaded before local-development decisions | Enforced the outdated Desktop stop, prevented operations through the incompatible Windows mount, and routed work to an isolated GitHub clone. |
| webdev | Loaded for repository website/app workflow | Preserved source/deployment separation and required independent production verification after Git operations. |

## SELF-SCORE

**8/10 for evidence discipline and session hardening; 2/10 for Phase D live acceptance completion.** I continued useful source work after the user's publication update, corrected an overconfident “old build” diagnosis, and did not fabricate production passes. The score is capped because the mandatory live identity/schema/payment gates, CI execution, provider/device journeys and exhaustive transcript-derived ledger remain blocked.
