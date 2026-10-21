# PHASE_STATE: spec 022 (single source of truth for every phase and agent)

> Each phase reads this first and updates the **Current** block last. History is append-only. No secrets.
> Contract: `docs/agentic/PHASE_WORKFLOW.md`.

## Current

| Field | Value |
|---|---|
| phase | **B** — ready to start |
| status | waiting for the lane sessions |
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
| S store | Haiku 5.5 max | phase-e/s | 0/8 | not started | — |
| SE sessions | Haiku 5.5 max | phase-e/se | 0/7 | not started | — |
| LG leagues | Haiku 5.5 max | phase-e/lg | 0/10 | not started | — |
| SEC security | Haiku 5.5 max | phase-e/sec | 0/6 | not started | — |
| MCP tools | Haiku 5.5 max | phase-e/mcp | 0/19 | not started | — |
| ADM admin UI | Haiku 5.5 max | phase-e/adm | 0/5 | starts after MCP T050 | — |
| UX perf/a11y | Haiku 5.5 max | phase-e/ux | 0/5 | not started | — |
| MEM membership | Haiku 5.5 max | phase-e/mem | 0/2 | not started | — |
| AD AdSense/content | Haiku 5.5 max | phase-e/ad | 0/10 | not started | — |
| HP HitPay | Haiku 5.5 max | phase-e/hp | 0/5 | not started | — |
| REC reconciliation | Haiku 5.5 max | phase-e/rec | 0/3 | not started | — |

### Migrations (Phase C)

| File | Dry run | Applied | Tracked | Verified |
|---|---|---|---|---|
| 20261022090000_league_conduct_acceptances | — | — | — | — |
| 20261022091000_refund_ceiling | — | — | — | — |
| 20261022092000_rpc_exposure_d10 | — | — | — | — |
| 20261022093000_membership_expiry_supersede | — | — | — | — |
| 20261022094000_mcp_tool_calls_reason | — | — | — | — |
| 20261022095000_session_participants_grants | — | — | — | — |
| 20261022096000_publish_cron_host | — | — | — | — |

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
- 2026-10-22 · A done: spec, plan, tasks (84), PROMPTS, HITPAY_FLIP_PROMPT, the ledger, the article engine; owner
  answers recorded. Pushed to main (see `git log`).
