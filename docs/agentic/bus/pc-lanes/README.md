> CURRENT ASSIGNMENTS: docs/agentic/bus/pc-lanes/PHASE_STATE.md. Owner update 2026-10-27: GPT-6 Luna, effort max; preserve the existing task plan and check reports before repeating work.

# PC lane prompts — launch many weak workers fast

Each file in this folder is a **complete, standalone worker prompt** (common rules + one lane + report format). To go fast:
1. Open one worker per lane you want to run (Agent tool with `model: haiku`, effort max, or separate Claude Code / Codex sessions on the same clone).
2. Give each worker the content of its file as the prompt. Nothing else is needed; they read the repo docs themselves.
3. **Run in parallel only lanes whose files are disjoint:** `RV1`, `SB-A`, `SB-B`, `SB-C`, `SB-D`, `SB-E`, `SB-F`, `LG-2` can all start now at the same time.
   Then: `RV2` after `RV1` · `RV3` after `RV2` · `RV4` after `RV3` · `SB-G` after `SB-E` · `SB-H` after `RV3` · `LG-1`, `LG-3`, `LG-4` any time (migrations are applied; but serialize edits to `src/lib/leagues.functions.ts` and `src/routes/leagues.$leagueId.tsx`) · `LG-5` last.
4. Workers never commit/push/apply migrations. The coordinator (`docs/agentic/PC_SWITCH_PROMPT.md`) reviews each report, re-runs the tests and `tsc`, commits explicit paths, applies any new migration with the md5-verified method (PC_SWITCH_PROMPT §5), regenerates the route tree, and pushes `cloud/023`.
5. Shared worktree: if several workers run at once, use ONE worktree per worker (`git worktree add ../w-<lane> cloud/023`) and merge by cherry-picking the coordinator's commits, or keep strictly to the allow-lists.

| Lane | Title |
|---|---|
| [RV1](RV1.md) | Review-attendance leftovers (claims migration `20261026160000`) |
| [RV2](RV2.md) | Review reminders server pipeline: leftovers |
| [RV3](RV3.md) | Review UI cards and wiring |
| [RV4](RV4.md) | Guest review matched by verified email (owner decision D2) |
| [SB-A](SB-A.md) | Test pins and evidence docs (no production code) |
| [SB-B](SB-B.md) | Chips/recurrence, chip states, sessions-tab scroll, T082 pins |
| [SB-C](SB-C.md) | Co-host grant/revoke UI (SB-03 = 022 T219 = 004 T113) |
| [SB-D](SB-D.md) | Host Move UI on the pitch (SB-23) |
| [SB-E](SB-E.md) | Waitlist on "Out" (SB-14/SB-15 = 022 T296/T297 = 007 T039/T040) |
| [SB-F](SB-F.md) | Home recap + counts + one QA rule (SB-13, SB-25, SB-24) |
| [SB-G](SB-G.md) | Roster host row + include_host (SB-08, SB-09) then SB-10/11 |
| [SB-H](SB-H.md) | Review list paging (SB-31) |
| [LG-1](LG-1.md) | League wiring leftovers (spec 024 US1–US7) |
| [LG-2](LG-2.md) | FR-029/FR-030 on every create path |
| [LG-3](LG-3.md) | Staff write RPCs |
| [LG-4](LG-4.md) | Anonymous projections |
| [LG-5](LG-5.md) | Privilege baseline + red triage |
