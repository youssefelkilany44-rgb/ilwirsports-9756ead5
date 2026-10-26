# PC lane phase state — canonical coordinator record

Updated: 2026-10-27 MYT. Coordinator: Codex /root.
Current work: resume the existing spec 023 session backlog, then spec 024 league lanes. Do not restart spec 022 Phase B or redo completed spec 023 T01–T26.
Branch: cloud/023. Verified remote base: cc03b3972 (origin/main and origin/cloud/023, fetched this session).
Coordinator worktree: D:/app/ilwirsports2/_codex_work/workspace-move-recovery/pc-coordinate-1027.
Latest owner model instruction overrides older Haiku text: GPT-6 Luna, reasoning effort max. Three worker slots available concurrently.

## Coordination contract

- All workers read this exact coordinator copy before each task. It is file-based asynchronous coordination.
- Every worker uses its own isolated worktree and the complete prompt at docs/agentic/bus/pc-lanes/<LANE>.md.
- Workers update their own docs/agentic/bus/pc-lanes/status/<LANE>.md after every task, with completed items, files, exact tests, blockers and next action; message the coordinator at each task checkpoint.
- Only the coordinator changes this table, reviews diffs, reruns tests/typecheck, commits explicit paths and integrates changes.
- Workers never commit, push, apply SQL, install dependencies, build, contact Lovable or read secrets. Preserve other work. Do not spawn descendants.
- A worker report is unverified until independently reviewed. Done means reviewed source and required checks; deployment is a separate gate.
- Do not run multiple tsc processes. Worker Vitest runs use one worker only. Coordinator owns typecheck and route regeneration.
- Standing decisions: keep footer links; host display name allowed; review-attendance claims are separate from QR validation; no review-attendance streak credit; HitPay sandbox.

## Lane queue

| Lane | Priority | Agent | Status | Depends on | Next |
|---|---|---|---|---|---|
| RV1 | P1 | rv1_luna | running | existing claims migration | Honest member XP copy, labels, streak exclusion |
| RV2 | P1 | unassigned | queued | RV1 integration | Reminder nudge/MCP/router leftovers |
| RV3 | P1 | unassigned | queued | RV2 integration | Wire review cards |
| RV4 | P1 | unassigned | queued | RV3 integration | Verified-email guest claim |
| SB-A | P1 | sba_luna | running | none | Pins and evidence |
| SB-B | P1 | sbb_luna | running | none | Recurrence/chips/map pins/scroll |
| SB-C | P1 | unassigned | ready | none | Co-host grant/revoke UI |
| SB-D | P1 | unassigned | ready | none | Host move pitch UI |
| SB-E | P1 | unassigned | ready | none | Waitlist on Out |
| SB-F | P1 | unassigned | ready | none | Home recap/counts/QA rule |
| SB-G | P1 | unassigned | queued | SB-E integration | Roster host/include_host |
| SB-H | P1 | unassigned | queued | RV3 integration | Review paging |
| LG-1 | P2 | unassigned | queued | sessions priority; serialize league files | Wiring |
| LG-2 | P2 | unassigned | ready after session slots | none | FR-029/030 create gates |
| LG-3 | P2 | unassigned | queued | serialize league files | Staff write RPCs |
| LG-4 | P2 | unassigned | queued | serialize league files | Anonymous projections |
| LG-5 | P2 | unassigned | queued | all other LG lanes | Privilege baseline and old reds |

## Evidence and blockers

- Initial audit: no active internal child workers before dispatch; other chats cannot be assumed inactive. Isolated worktrees prevent overlapping source edits.
- Remote docs report 647 passing tests, 9 intentional RV2 failures and 15 older league failures. These are historical results, not rerun evidence from this session.
- LIVE_DB_PROVEN: a read-only query this session confirmed tracking rows for migrations 140000/140100/140150/140200/140300/160000; do not reapply. Runtime effects remain separately verified.
- Available tools discovered: Lovable query_database and ILWIR SPORTS connector. No Lovable-agent messaging authorized.
- No local production build. Publish/live verification, native-speaker review and owner-gated store/marketing work remain open.

## History

- 2026-10-27: fetched both remote branches at cc03b3972, preserved release/022, created dedicated coordinator and isolated RV1/SB-A/SB-B worktrees. No implementation changes yet.
- 2026-10-27 checkpoint: RV1/SB-A/SB-B running; session-core verifier PASS 39 assertions. Skill-tool capability is not exposed; workers must record actual SKILL.md reads rather than invent Skill-tool invocations.
