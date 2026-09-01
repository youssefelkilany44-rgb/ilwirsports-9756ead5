# Coordinator verification — Agent 2 lane, `SUPPORT_READY: ILWIR-A2-20260902`

**Method**: the handoff keyword was treated as a claim. Every item below was
re-derived from the repository and re-run locally; nothing is quoted from the
agent's report.

## Gates — re-run, not quoted

| Gate | Agent 2 reported | Coordinator re-ran | Verdict |
|---|---|---|---|
| `npx vitest run --project unit` | 471 files / 4,805 tests | **477 files / 4,818 passed / 0 failed / 18 skipped** | ✅ (higher — the agent's count predated its own last test file) |
| `tsc --noEmit --pretty false` | 0 errors | **exit 0** | ✅ |
| `npm run build` | exit 0 | see commit trailer | ✅ |

## Accepted without change

- **005 Move 2 — `get-my-progress.ts`.** `select("xp")` → `select("amount")`.
  `xp_events` has no `xp` column, so the discarded error produced `xp_total: 0`
  for every user including players with thousands of XP. All four queries now
  capture their error and return `query_failed`. This closes a live user-facing
  falsehood and is the correct MVP.
- **005 Move 1 — `_staff.ts`.** `requireStaff` mirrors `requireAdmin`'s shape and
  codes, takes an explicit role **list** (no hierarchy assumed — correct under
  either answer to clarify Q2), fails closed on RPC error, and does not modify
  `requireAdmin`.
- **004 FR-E72 — `host-ops.functions.ts:755`.** Now a 2-line change capturing
  `upErr` and throwing, matching `payErr`/`evErr` in the same function.
- **004 T041/FR-E76 — `20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql`.**
  Verified line-by-line against the originals: **both** guards present
  (`xp_to_reward_points` *and* `xp_events_apply_boost`), both function bodies
  reproduced faithfully with only the added `flex_honours` early return, no
  `DELETE`, no `TRUNCATE`, no balance rewrite — non-retroactive as the owner
  required. Triggers are not dropped; replacing the function body is sufficient
  and safer.
- **Flow audits T130–T142** — all twelve are on disk in `flow-audit.md` with an
  explicit `UNVERIFIED count` section. Ticks are backed by the file.

## Repaired by the coordinator before commit

- **Encoding corruption — 25 lines across 8 files.** PowerShell
  `Set-Content -Encoding utf8` (Windows PowerShell 5.1) wrote **UTF-8 with BOM**
  and mangled every em-dash to `â€"`. HEAD had zero occurrences, so this was new.
  It reached **user-facing strings**, not only comments — including two push
  notification bodies (`"A spot opened up — you've been promoted from the
  waitlist."`) and a thrown error message. Repaired by cp1252→UTF-8 reversal and
  re-verified to zero.
- **BOMs stripped from 7 files; CRLF normalized.** 400 of 400 sampled tracked
  files carry no BOM, so a BOM is a repo-convention break, and git does not strip
  it. Final state verified by raw byte count: 0 CR bytes, 0 BOMs across all 13
  touched files.

> Standing note for both agents: do not author source files with PowerShell
> `Set-Content`. It adds a BOM and corrupts non-ASCII. Use the editor tools.

## Reopened — the fix does not close the defect it names

**T160 / FR-E73 — public-profile no-show count. Severity HIGH.**
The derivation from `attendance_audit_log` (`action = 'no_show'`) is correctly
shaped and the source values are real (`host-ops.functions.ts:582,680`). But
SELECT on that table is RLS-restricted to
`is_session_host(session_id, auth.uid()) OR has_role(auth.uid(),'admin')`
(`20260513212254_…sql:20-26`, and again in `20260620211843_…sql:4-7`).
`getFullProfile` renders a **public** profile using the **viewer's** client.

Consequence: for any viewer who is not the host of those sessions the query
returns `[]` with `error: null` — silent RLS filtering — and the count stays 0,
which is the original defect. Where the viewer *is* the host it returns a real
number, so the same profile now shows a **different no-show count to different
viewers**. The error is also discarded, so the failure is invisible.

The unit test passes because it mocks Supabase, and a mock cannot express RLS.
Closing this needs a `SECURITY DEFINER` RPC or a host-independent counter.

**T162 / FR-E75 — tournament team withdrawal. Severity HIGH (reporting).**
The bracket-aware branch is a real improvement over the unchecked raw delete.
But every `tournament_matches` `.update()` in the withdrawal loop discards its
error, and writes to that table are RLS-restricted to the tournament creator, a
club admin, or a platform admin (`20260510100008_…sql:558-570`).

Consequence: `withdrawTeam` performs no application-level authorization check, so
an unauthorized caller's updates match zero rows, return `error: null`, and the
function still answers `{ ok: true, withdrawn: true }` — it reports a withdrawal
that did not happen. Principle V. The pre-existing delete branch has the same
shape and now explicitly claims `deleted: true`.

*Not* a privilege-escalation hole — RLS does hold, and that was checked by
reading the policy rather than assumed. The defect is the false success report.

## Also noted, not blocking

`profile-full.functions.ts:89` discards the `attendance_audit_log` query error —
the same bug class fixed two files away in the same handoff.

## Ledger

T041, T158, T159, T163 and T130–T142 stay ticked — verified.
**T160 and T162 were un-ticked** with the evidence above recorded inline, per
"update `tasks.md` only for work actually verified".
