> ACTIVE PC CONTINUATION (2026-10-27): read docs/agentic/bus/pc-lanes/PHASE_STATE.md before assigning work. The Spec 022 table below is a historical snapshot; do not restart completed lanes.

# PHASE_STATE: spec 022 (single source of truth for every phase and agent)

> Each phase reads this first and updates the **Current** block last. History is append-only. No secrets.  
> Contract: `docs/agentic/PHASE_WORKFLOW.md`.

## Current

| Field          | Value                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------- |
| phase          | **B** — ready to start                                                                             |
| status         | waiting for the lane sessions                                                                      |
| spec_dir       | `specs/022-launch-exit-control-and-growth`                                                         |
| branch         | `fix/017-launch-blockers` (lanes: `phase-e/<lane>`)                                                |
| base_sha       | see the history line "A done" (the commit pushed 2026-10-22)                                       |
| pushed_sha     | same as base_sha until Phase C                                                                     |
| live_sha       | **owner must Publish** (`/version.json` on ilwirsports.app still shows the older build until then) |
| HitPay         | SANDBOX (flip only via `HITPAY_FLIP_PROMPT.md` after Phase D = 100%)                               |
| Article engine | ready; starts after T058 (MCP `store_create_article`) ships                                        |

### Lanes (Phase B)

| Lane                        | Model         | Branch      | Tasks | Status                                                                                                                 | Requests to other lanes                                                |
| --------------------------- | ------------- | ----------- | ----- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| S store                     | Haiku 5.5 max | phase-e/s   | 8/8   | **converged** (`16fe80dc0`) — T012 D3-F3 fixed in `product-authority.server.ts`, T013 one `errorComponent` on `admin.store`, T014 `getPreviewOrder` returns null, T015 sandbox settlement guard | 2 × SM (D3-F2 message mapping, publish idempotency key) + 1 × ADM (`admin.tsx` errorComponent denial branch) |
| SE sessions                 | Haiku 5.5 max | phase-e/se  | 5/7   | **in progress** — T021, T022, T024, T025, T026 closed; T020 needs a perf trace, T023 needs a cross-lane key change     | 1 × SEC (session_participants view split)                              |
| LG leagues                  | Haiku 5.5 max | phase-e/lg  | 0/10  | not started                                                                                                            | —                                                                      |
| SEC security                | Haiku 5.5 max | phase-e/sec | 5/6   | **in progress** — T040, T042, T043, T044, T045 closed; T041 blocked (needs the SE view split)                          | 1 × SE (split session_participants reads)                              |
| MCP tools                   | Haiku 5.5 max | phase-e/mcp | 0/19  | not started                                                                                                            | —                                                                      |
| ADM admin UI                | Haiku 5.5 max | phase-e/adm | 5/5   | **converged** (`9e09e9b2b`) — T070 `/admin/sessions` index, T071 `/admin/signups`, T073 archive tool pinned (was already built), and the `admin.tsx` denial branch that closes D3-F5 for `/admin/users` + `/admin/roles` | closes S's request to ADM |
| UX perf/a11y                | Haiku 5.5 max | phase-e/ux  | 5/5   | **converged** (`2807bc90c`) — T080 reserved the `/leagues` card at its real 122 px, T081 ungated the hero LCP, T082 fixed D11-F3..F6 + a bonus `nested-interactive`. CLS/LCP **numbers** still need Phase D; causes are fixed | —                                                                      |
| MEM membership              | Haiku 5.5 max | phase-e/mem | 2/2   | **converged** (`4cffc7e89`)                                                                                            | —                                                                      |
| AD AdSense/content          | Haiku 5.5 max | phase-e/ad  | 4/10  | **in progress** — T100, T101, T106, T107 closed. T101 added `/cookies`, `/disclaimer`, `/editorial-policy` (restating, `[OWNER REVIEW]` on everything new), footer + sitemap entries, and made `/faq` indexable. T102/T103/T104/T105/T109 open | 1 × MCP (T058) |
| HP HitPay                   | Haiku 5.5 max | phase-e/hp  | 4/5   | **in progress** — T110, T111, T112, T113 closed; T114 (official docs research) open                                    | —                                                                      |
| REC reconciliation          | Haiku 5.5 max | phase-e/rec | 1/3   | **in progress** — T121 closed with live proof; T120 inventory not attempted                                            | —                                                                      |
| RV reviews/recap/journal    | Haiku 5.5 max | phase-e/rv  | 0/16  | not started (recap after SE T021; blog after AD T101/T102)                                                             | —                                                                      |
| DX diagnostics/staff lens   | Haiku 5.5 max | phase-e/dx  | 3/4   | **in progress** — T150, T152, T153 closed; T151 blocked on client_errors.user_id                                       | 1 × SEC (client_errors user id)                                        |
| SM MCP store+sessions final | Haiku 5.5 max | phase-e/sm  | 0/6   | not started                                                                                                            | —                                                                      |
| RS audience research        | Haiku 5.5 max | phase-e/rs  | 1/1   | **converged** (`43b8124b9`) — `docs/research/audience-2026-10.md`, every claim graded. **Kotam unverified** (no source found); R3 sisters'-attendance privacy flagged launch-blocking | —                                                                      |
| RF refactor                 | Haiku 5.5 max | phase-e/rf  | 0/1   | after all other lanes converge                                                                                         | —                                                                      |

### Migrations (Phase C)

| File                                                             | Dry run | Applied                                              | Tracked              | Verified       |
| ---------------------------------------------------------------- | ------- | ---------------------------------------------------- | -------------------- | -------------- |
| 20261022080000_mirror_drizzle_club_verification_audit_admin_read | n/a     | **live already** (bot, drizzle, verified 2026-10-22) | tracking row pending | policy present |
| 20261022090000_league_conduct_acceptances                        | —       | —                                                    | —                    | —              |
| 20261022091000_refund_ceiling                                    | —       | —                                                    | —                    | —              |
| 20261022092000_rpc_exposure_d10                                  | —       | —                                                    | —                    | —              |
| 20261022093000_membership_expiry_supersede                       | —       | —                                                    | —                    | —              |
| 20261022094000_mcp_tool_calls_reason                             | —       | —                                                    | —                    | —              |
| 20261022095000_session_participants_grants                       | —       | —                                                    | —                    | —              |
| 20261022096000_publish_cron_host                                 | —       | —                                                    | —                    | —              |
| 20261022097000_session_reviews                                   | —       | —                                                    | —                    | —              |
| 20261022098000_article_comments_reactions                        | —       | —                                                    | —                    | —              |

**Migration path (checked 2026-10-22):** the Lovable connector `query_database` on project  
`30f83fcd-12f5-4c50-9ee3-df47d5332543` runs as role `postgres`. 15/15 spec-021 migrations are tracked (latest  
`20261020090000`) and 0 sessions are idle in transaction. Phase C applies through it after the owner says "apply  
migrations" (Constitution VI).

### Phase D score

| Metric                | Value |
| --------------------- | ----- |
| overall % (non-owner) | —     |
| open P0/P1            | —     |
| error gate            | —     |
| UX score              | —     |

### Blockers

| ID                                                           | Owner?   | Fix                                                   |
| ------------------------------------------------------------ | -------- | ----------------------------------------------------- |
| Publish of the pushed SHA                                    | owner    | press Publish in Lovable                              |
| qa-admin password weak                                       | owner    | rotate it in the vault and on the account             |
| QA data archive (8 sessions, 3 products, klklkk, KLlll club) | owner OK | MCP `admin_qa_data_cleanup` (T059) dry-run → owner OK |
| Founder bio, owner notes                                     | owner    | `docs/content/owner-notes.md`                         |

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
