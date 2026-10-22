# PHASE_STATE: spec 022 (single source of truth for every phase and agent)

> Each phase reads this first and updates the **Current** block last. History is append-only. No secrets.
> Contract: `docs/agentic/PHASE_WORKFLOW.md`.

## Current

| Field | Value |
|---|---|
| phase | **B** — implementation running |
| status | root coordinates integration/review; delegated AD, MCP, SM, and ADM executors active |
| spec_dir | `specs/022-launch-exit-control-and-growth` |
| branch | `fix/017-launch-blockers` (lanes: `phase-e/<lane>`) |
| base_sha | see the history line "A done" (the commit pushed 2026-10-22) |
| pushed_sha | same as base_sha until Phase C |
| live_sha | **owner must Publish** (`/version.json` on ilwirsports.app still shows the older build until then) |
| HitPay | SANDBOX (flip only via `HITPAY_FLIP_PROMPT.md` after Phase D = 100%) |
| Article engine | ready; starts after T058 (MCP `store_create_article`) ships |

### Lanes (Phase B)

| Lane | Model | Branch | Tasks | Status | Requests to other lanes |
|---|---|---|---|---|---|
| S store | Haiku 5.5 max | phase-e/s | 4/8 | **in progress** — T010, T011, T016, T017 closed; T012 blocked on SM; T013/T014/T015 not done (reasons in `lanes/s.md`) | 3 × SM (package slot code, unlink-on-missing, publish idempotency key) |
| SE sessions | external writer | phase-e/lg (stacked) | 7/7 | Reported converged on pinned `f46b84e9f`, now integrated; requested T020/T023 suites pass locally (33/33); coordinator full typecheck pending | T020 deployed INP measurement remains a Phase D gate; SEC T041 host-view request closed in this integration |
| LG leagues | external writer | phase-e/lg | 10/10 | Reported complete on pinned `f46b84e9f`, now integrated; requested T030/T038 suites pass locally (25/25); coordinator full typecheck pending | T039 has four unresolved scoring-owner questions; scoring conformance is not proven |
| SEC security | external writer | phase-e/lg (stacked) | 6/6 | Reported complete on pinned `f46b84e9f`, now integrated; requested T041 PGlite suite passes locally (14/14); coordinator full typecheck pending | Migration `20261022095000` is not applied to production |
| MCP tools | GPT-6 Luna max | phase-e/mcp | 2/19 | T050 0555f689f, T051 91486ec5e + own tsc exit 0; T052 17 focused tests green, tsc queued | SM safe-error helpers pending |
| ADM admin UI | GPT-6 Luna max | codex/022-b-coordinate | 5/5 | T070 `68dbe6c0c`, T071 `39a0ad0eb`, T072 `27dbbd230`, T073 `991548123`, T074 scoped audit clean; focused tests 4/4, 4/4, 10/10, 2/2; coordinator incremental tsc exit 0 | No ADM tasks remain; Phase D browser/device proof and whole-feature integration remain separate |
| UX perf/a11y | Haiku 5.5 max | phase-e/ux | 1/5 | **in progress** — T083 closed; T080/T081 need Phase D measurement; axe-core is installed (root-verified), T082 implementation/testing remains pending | — |
| MEM membership | Haiku 5.5 max | phase-e/mem | 2/2 | **converged** (`4cffc7e89`) | — |
| AD AdSense/content | GPT-6 Luna max | phase-e/ad | 5/10 | T101 c9db3e53b, T103 fb2168b5a; 9 focused tests + own tsc exit 0; T102 owner-bio blocker | MCP T058 pending; RV blog handoff after T104 |
| HP HitPay | root | codex/022-b-coordinate | 5/5 | converged locally; T114 65efb89b1, 15 focused docs tests + tsc exit 0 | — |
| REC reconciliation | Haiku 5.5 max | phase-e/rec | 1/3 | **in progress** — T121 closed with live proof; T120 inventory not attempted | — |
| RV reviews/recap/journal | Haiku 5.5 max | phase-e/rv | 0/16 | not started (recap after SE T021; blog after AD T101/T102) | — |
| DX diagnostics/staff lens | Haiku 5.5 max | phase-e/dx | 3/4 | **in progress** — T150, T152, T153 closed; T151 blocked on client_errors.user_id | 1 × SEC (client_errors user id) |
| SM MCP store+sessions final | GPT-6 Luna max | phase-e/sm | 0/6 verified complete | T162 provisional; T160/161/163 focused green, own type gate pending | MCP normalization/import-status requests |
| RS audience research | root | codex/022-b-coordinate | 1/1 | converged locally; T175 2a2b473df, eight primary sources and ten mapped recommendations | — |
| RF refactor | Haiku 5.5 max | phase-e/rf | 0/1 | after all other lanes converge | — |

### Migrations (Phase C)

| File | Dry run | Applied | Tracked | Verified |
|---|---|---|---|---|
| 20261022080000_mirror_drizzle_club_verification_audit_admin_read | n/a | **live already** (bot, drizzle, verified 2026-10-22) | tracking row pending | policy present |
| 20261022090000_league_conduct_acceptances | — | — | — | — |
| 20261022091000_refund_ceiling | — | — | — | — |
| 20261022092000_rpc_exposure_d10 | — | — | — | — |
| 20261022093000_membership_expiry_supersede | — | — | — | — |
| 20261022094000_mcp_tool_calls_reason | — | — | — | — |
| 20261022095000_session_participants_grants | — | — | — | — |
| 20261022096000_publish_cron_host | — | — | — | — |
| 20261022097000_session_reviews | — | — | — | — |
| 20261022098000_article_comments_reactions | — | — | — | — |

**Migration path (checked 2026-10-22):** the Lovable connector `query_database` on project
`30f83fcd-12f5-4c50-9ee3-df47d5332543` runs as role `postgres`. 15/15 spec-021 migrations are tracked (latest
`20261020090000`) and 0 sessions are idle in transaction. Phase C applies through it after the owner says "apply
migrations" (Constitution VI).

### Phase D score

| Metric | Value |
|---|---|
| overall % (non-owner) | — |
| open P0/P1 | — |
| error gate | — |
| UX score | — |

### Blockers

| ID | Owner? | Fix |
|---|---|---|
| Publish of the pushed SHA | owner | press Publish in Lovable |
| qa-admin password weak | owner | rotate it in the vault and on the account |
| QA data archive (8 sessions, 3 products, klklkk, KLlll club) | owner OK | MCP `admin_qa_data_cleanup` (T059) dry-run → owner OK |
| Founder bio, owner notes | owner | `docs/content/owner-notes.md` |

**NEXT:**
- `specs/022-launch-exit-control-and-growth/PROMPTS.md` → "PROMPT B": one session per lane (11 lanes; ADM after MCP
  T050).
- Or paste `ORCHESTRATOR_PROMPT.md`, which tells you exactly what to do.

## History (append-only)

- 2026-10-21 · A started. Phase D package reviewed; passwords scrubbed from 35 unpushed commits (history rebuilt;
  backup `backup/phase-d-pre-scrub-20261021`, local only).
- 2026-10-22 · Bot merged (32 commits: MCP build fix in start.ts middleware OK; drizzle migration system added; A-B-A guard stripped a 6th time → restored, race tests 5/5). Main 97ee3ccbf.
- 2026-10-22 · A round 2: reviews/recaps/journal (RV), diagnostics + staff lens (DX), MCP store/session final stage (SM), refactor (RF), audience research (RS) added.
- 2026-10-22 · A done: spec, plan, tasks (84), PROMPTS, HITPAY_FLIP_PROMPT, the ledger, the article engine; owner
  answers recorded. Pushed to main (see `git log`).
- 2026-10-22 · B started (single writer, lanes serial): lanes S and MEM. S closed T010 (member_discount_pct),
  T011 (publish replay), T016 (refund ceiling, migration 091000) — T012 blocked on SM, T013/T014/T015 open with
  reasons. MEM converged 2/2 (T090 expiry+supersede, migration 093000; T091 live inventory: 5 accounts, not 3).
  14 lanes still `not started`. `git fetch` unavailable in that shell, so base_sha is UNVERIFIED vs origin.
- 2026-10-22 · B pass 3: SE 5/7 (T021/T022/T024/T025/T026), AD 3/10 (T100/T106/T107), HP 4/5 (T110/T111/T112/T113), UX 1/5 (T083). 24 of 84 tasks closed. LG branched but T033 deferred: deleting the duplicate autoConfirmStaleMatchSheets changes competition-result semantics through an RPC whose threshold is not traceable from the TS side.
- 2026-10-22 · B continued: lane SEC 5/6 (T040 has_role role oracle closed, migration 092000; T042 hardening
  prose out of the browser bundle; T043 worship tables denied + contact/bank masking in admin_select; T044
  staff gate proven before every staff mutation; T045 audit). T041 BLOCKED: a column revoke on
  session_participants would break the block/remove UI that reads moderation_status — needs the SE view split
  (REQUEST filed). Branches stacked: phase-e/s → mem → sec → ux.

- 2026-10-23 · B resumed by owner after usage reset. Coordinator worktree: workspace-move-recovery/phase-b-coordinate, branch codex/022-b-coordinate, HEAD 2a2b473df. GPT-6 Luna max executors: phase-b-ad (56a95b8ab), phase-b-mcp (73a3ebd7b), phase-b-sm (209e730a4). These are separate, not yet integrated branches. External WorkBuddy screenshot shows SE T020/T023 and SEC T041 active: reserve those lanes plus LG for that writer; do not redo them.
- 2026-10-23 · Verified coordinator deltas: HP T114 65efb89b1 (15 docs tests + tsc exit 0); S T012 package-preservation half a733feac5 (6 authority + 6 schema tests, tsc exit 0; task still open pending SM); SM T161 cache prerequisite 1a9c52a34 (3 tests + tsc exit 0); RS T175 2a2b473df. ADM T070 source currently uncommitted: 4 focused + 9 session contract tests and 39 disposable SQL assertions green, full tsc session 89469 exit 0. No runtime/deployed proof.
- 2026-10-23 · MCP T050 committed 0555f689f, lane checkpoint 73a3ebd7b; T051 19 focused tests green, own full tsc running. AD T101 c9db3e53b / checkpoint 56a95b8ab; T103 currency regression fixed, 9 focused tests green, own tsc queued. SM T162 commits provisional: own tsc failed test typing; fixes now focused 24/24, own tsc rerun queued. Never accept those as converged before their gates.
- 2026-10-23 · Fetch succeeded using command-scoped credential helper override; origin/main 465bb9d44. Three newer bot commits are NOT merged: their previewAuthStorage diff removes the A-B-A guard. Review/retain that guard during Phase C. No push, production SQL, production build, live E2E, payment flip or Lovable invocation performed.
- 2026-10-23 · ADM T071 `39a0ad0eb`: new guarded signup and promo-code routes over existing server authorities; focused tests 4/4. T073 archive UI tests 2/2; coordinator incremental TypeScript exit 0 included both test files. T073 task checkpoint remains separate. ADM execution delegated to GPT-6 Luna max; root coordinates/reviews.
- 2026-10-23 · ADM T073 `991548123`: existing league archive UI satisfies preview-first and explicit confirmation behavior; focused test 2/2, no route source change. T074 audit/convergence remains.
- 2026-10-23 · ADM T074: scoped convergence assessed T070–T074 and ADM-mapped FR-038 / FR-032 write behavior; no actionable ADM gaps, no convergence tasks appended. T074 closed separately; this does not claim whole-feature convergence. MCP T063 remains open for MCP tool coverage. `axe-core` is installed per root verification; UX T082 implementation/testing remains pending.
- 2026-10-23 · Integrated the pinned external commit `f46b84e9f6393ff212b54f36a21a95b826ea8884` into `codex/022-b-coordinate`. Requested SE suites 33/33, SEC T041 PGlite 14/14, and LG T030/T038 suites 25/25 passed locally when run serially. The first concurrent run had one LG source-scan timeout under PGlite contention; the exact scan passed isolated in 697 ms and the serial five-suite rerun passed 72/72. Coordinator full typecheck remains pending the MCP T052 and AD T104 gates and the next coordinator pin bundle. T039's four scoring-owner questions remain unresolved; migration 095000 is not applied.
