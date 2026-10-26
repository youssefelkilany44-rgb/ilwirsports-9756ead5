# AGENTIC STATE — ILWIR spec 022 (shared bus, outside every branch/worktree — the ONE place agents coordinate)

Bus path: `D:\app\ilwirsports2\_codex_work\.agentic\ilwir\022\` (not in git; Phase C snapshots it into the spec folder)
Repo: `D:\app\ilwirsports2\_codex_work\phase-c-0929` · spec `specs/022-launch-exit-control-and-growth`

## CURRENT

| Field | Value |
|---|---|
| phase | **C — code PUSHED** main = 30fe8acdb (fast-forward from 465bb9d44, guard OK). Migrations dry-run 13/13 OK, NOT applied — owner yes/no. Do NOT Publish before migrations (095000 goes right AFTER Publish). Then Phase D. |
| origin/main | `30fe8acdb` docs(022): PHASE_STATE — Phase C complete (code) |
| HitPay | SANDBOX |

### Lane truth (best evidence across branches; ⚠ = divergent copies — Phase C must reconcile)

| Lane | True status | Evidence | Note |
|---|---|---|---|
| S | ⚠ converged 8/8 in main checkout (`16fe80dc0`, branches `phase-e/lg`, `handoff/phase-c-0929`) BUT `phase-e/s` shows 5/8 (`a391f9fc7`) | two agents worked the same lane unaware of each other | Phase C: keep the converged one, diff the other for anything extra |
| UX | ⚠ converged 5/5 (`2807bc90c`, main checkout) BUT `phase-e/ux` shows 1/5 (`37b78dc6b`) | same duplicate-work issue | same |
| SE, LG, SEC, ADM, HP, MEM, RS | converged | lane files on `phase-e/lg` | — |
| MCP | converged | `phase-e/mcp` | — |
| DX | converged 4/4 | `phase-e/mcp` copy | — |
| AD | 9/10 | `phase-e/ad` | 1 task left |
| RV | 5/16 | `phase-e/rv` | 11 left |
| SM | 2/6 (T161, T165) | `phase-e/sm` | T160, T162, T163, T164 left |
| REC | 1/3 (T120 partial) | `phase-e/rec` (worktree under `C:\Users\joo\.codex\worktrees\`) | 2 left |
| RF | not started | — | runs after all others |

**Remaining Phase B work:** RV 11 · SM 4 · REC 2 · AD 1 · RF 1 = **19 tasks**. Then Phase C.

**NEXT:** paste `UNIVERSAL_PROMPT.md` (this folder) into 4–5 cheap agents (Haiku 5.5 max). They claim RV, SM, REC, AD
and later RF themselves. When every lane is done → paste the same prompt into Opus, which runs Phase C.

## CLAIM PROTOCOL (every agent, see template v2)
Each `lanes/<lane>.md` starts with `claimed_by:` and `heartbeat:`. Claim = write your agent id + now (MYT).
A claim is **stale** after 45 min without a heartbeat → another agent may take over and must say "TOOK OVER from <id>".

## JOURNAL (append-only, one line per event)
- 2026-10-24 · bus created by Opus; lane states migrated from branches; divergence on S and UX recorded.
- 2026-10-24 05:50 MYT · Opus: Phase C fix lanes W1–W7 committed (50de02681..4dad76337); migrations 090000–099000 dry-run OK on live (rolled back); awaiting owner "apply migrations? yes/no"; 095000 must apply AFTER Publish.
- 2026-10-24 · Opus: PUSHED 30fe8acdb to main (322 commits, ff). Full suite 1362 files: only 2 owner-pending failures new vs origin/main. Waiting: owner migrations yes/no, S-M04, HitPay LIVE-3, audit-failure policy.
- 2026-10-24 ~16:00 MYT · Opus: owner said "apply migrations" → APPLIED LIVE + tracked: 080000, 090000–094000, 096000–099300 (13). 095000 waits for Publish (live code still reads the narrowed participant columns). Live finding fixed: conduct hash parity (099300). Bot build fix f6eb9a58b merged; A-B-A guard restored (8th) ed69fed18. One Haiku 5.5 worker running Phase C.2 (PHASE_C2_HAIKU_PROMPT.md). 122 older untracked migration files → probe pending (C2-09).
- 2026-10-24 · Opus: C2-09 probe run on live (396 objects / 122 older files): 16 missing → 11 superseded on purpose (slug trigger, attendance stamp fns, 3-arg consume challenge, old policies, seed helper, 080000-dropped audit policy); APPLIED 4 real gaps: 20260912120000 orders.paid_at, 20260912090000 admin_list_public_schema_metadata, 20260905020200 discount_codes.currency, 20260904030400 league_standings_snapshot. HELD for owner: 20260904030300 season-close-daily cron (auto-closes active seasons past end_date daily). Haiku worker #2 running C2-05..08,10 + C3.
- 2026-10-24 · Opus: worker #2 done C2-05 (HitPay settings) + C2-06 partial. Fixed: node_modules (own bun install --frozen-lockfile, 1378 pkgs; was a junction to stale head-check), R11 (65441d1d0, live no-op REVOKE). APPLIED LIVE 20261024100000_hitpay_admin_settings (keys only via service_role; no settings row → env still decides). Decided: recurring-billing keeps deprecated webhook param until Phase D proves dashboard delivery; GO LIVE probe = read-only GET. Author facts → AUTHOR_FACTS_YUSUF_HATEM.md (no PII). Worker #3 running: C3-E1 → C2-06 rest → C2-07 → C2-08 → C3-E/A/B/C/F/D.
- 2026-10-25 · Opus: worker #3 landed C3-E1 (504af9018/e75905743/fbcf3bdfb, verified 16/16), C2-06 (9ab07e1af), C2-07 (73a0696ce, 5054f5d64); guard OK. Cron 20260904030300 → enable right AFTER Publish with 095000 (live build still has the broken route). Worker #4 (Haiku max) running: commerce-order-writer baseline/fix → from_json atoms → C2-08 → C3-E (+overrideDisputes restore) → C3-A/B/C/F/D.
- 2026-10-25 · Opus: worker #4 landed order-writer pin fix (1409988d0), reservation pin, from_json atoms, C2-08 authorship (ea552fa2a), C3-E season-close gate + staff dispute override + admin_close_season on canonical engine (1db99d8c0, 414f8d724), C3-F table, C3-D rows; guard OK at 414f8d724. Decisions taken (no owner ask): keep bio/cookie wording, no reply time, author data already clean live (0 rows), keep server-gated close, playoffs follow qualifier_rules.top_n, add Profile "Help & Legal", d9 test uses bun.lock. Worker #5 (Haiku max) running: those fixes → C3-E remainder → C3-F tests → C3-A → C3-B → C3-C.
- 2026-10-25 · Opus: worker #5 landed playoff size from qualifier_rules (dd40e1fbb), Profile Help & Legal (ede9c01a6), d9 vs bun.lock, staff_set_season_playoff_size tool (139 tools), C3-F tests, C3-A admin nav (8 sections, 100 entries) — guard OK at 08a10664a. APPLIED LIVE 20261025120000_season_playoff_top_n. Decided: organizers may set playoff size too; Help&Legal translations → Phase D native check; package-lock left stale (Lovable uses bun.lock). Worker #6 (Haiku max) running: C3-E remainder slices 1-8. Then worker #7: C3-B (admin analytics) + C3-C (connectors).
- 2026-10-25 · Opus: owner low on usage → worker #6 STOPPED mid TASK 1 (3 uncommitted files: playoff-size.ts, season-playoff-size.server.ts, 022-c3-e-organizer-playoff-size.test.ts). Standalone handoff for an external/weak agent: HANDOFF_PROMPT_PHASE_C_FINISH.md (tasks 1–10, no push). Coordinator still owes after review: push → owner Publish → apply 095000 + enable season-close cron → live verify → Phase D prompt.
- 2026-10-26 · Opus: external agent landed C3-E slices 1–2 + lifecycle (57bec5490, 65fc99e3b; bc30a783e stale) with an uncommitted correction. Launched one Haiku 5.5 max finish worker with PHASE_C4_FINISH_BRIEF.md (correction → C3-E d–i → campaigns/custom FCM+email (admin, host, MCP) → MCP uptime → sessions+store regression → C3-B → C3-C). Wrote PHASE_D_PROMPT_WEAK_MODEL.md (real-user lanes D0–D9, anti-hallucination rules, sandbox-only money, +qa accounts, passwords only in D:\qa-auth\accounts.md).
- 2026-10-26 coordinator(opus): applied 20261026090000/090100/110000 live + tracked; pushed main f6eb9a58b..ab564197d (guard OK). Waiting on owner Publish; then 095000 + season-close cron + /version.json probes. Next worker brief: PHASE_C5_FINISH_BRIEF.md.
- 2026-10-26 coordinator(opus): Publish confirmed (/version.json = ab564197d). Applied LIVE + tracked: 20261022095000 (participant column grants; anon already had no access) and 20260904030300 (cron season-close-daily jobid 361, 03:00 UTC; endpoint 401 without bearer, 404 control). Merged 10 bot commits (f055fd3e6 club conduct hash) into release/022, restored A-B-A guard (8th removal), pushed main f055fd3e6..df1d3e7bd (guard OK). Re-ran 19 worker test files 172/172. Wrote spec 023 (session links/clarity/lineup) + WORKER_PROMPT.md. Route-tree tool: .agentic/ilwir/022/tools/gen-route-tree.mjs (byte-identical on current routes).

## 2026-10-26 · Owner reminder — PHASE D NOT STARTED (any lane)
- Owner: Phase D has not started for any task (2–3 days). Run it ONLY after Phase C finishes (C5 leftovers + spec 023).
- Prompt ready: `PHASE_D_PROMPT_WEAK_MODEL.md` (2026-10-25). Before handing it over, add a D2 addendum for spec 023:
  slug review link `/session/<slug>/review`, `/sessions/<id>/review` + `/checkin` render (no "data is undefined"),
  ended-session cleanup, lineup pick team/position, paid tick "Pending host approval", WhatsApp share/copy-then-open,
  host MCP payment-by-name + receipt link, Flex visuals. Also D-check `season-close-daily` cron run.
- Order: 023 worker reports → coordinator review + apply 130000/130100 live → push → owner Publish → verify live → give owner Phase D prompt.

## 2026-10-26 · Spec 023 expanded (coordinator)
- Owner rule: EVERY session gets an auto article at create (createSessionCore, non-critical); reviews = its comment
  section; review card for host+players after end (+10 XP only w/ verified check-in). AdSense-safe: noindex + out of
  sitemap/blog index until sessionArticleIndexable; private → draft; QA → none. AGENTS.md carve-out added.
- Teams 2–4 for football AND futsal; futsal 1-2-1 = GK + 4 = 5; 4v4 = "2-1".
- WORKER_PROMPT.md now covers ALL remaining build tasks (023 T01–T27 incl. C5 marketing email) + per-task skills.
- Progress file moved INTO repo: specs/023-session-lineup-and-clarity/PROGRESS.md (PC + cloud share it).
- Cloud kit: 24 skills copied to repo .claude/skills, docs/agentic/CLOUD_SESSION.md, root CLAUDE.md, route generator
  copy docs/agentic/tools/gen-route-tree.mjs.txt. Cloud works on branch cloud/023 only; one writer at a time.
- New migration expected: 20261026130200_session_articles.sql (+ cron job session-articles every 10 min, coordinator).
