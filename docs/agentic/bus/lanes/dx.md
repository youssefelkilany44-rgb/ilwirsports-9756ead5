<!-- source: phase-e/mcp (2026-10-23_03:00) -->
claimed_by: none
heartbeat: -
# Lane DX: status (only this lane writes here)

status: converged (4 of 4 closed)
tasks: 4/4 (T150, T151, T152, T153)
last_commit: 3c694e337
focused_tests: PASS — 022-dx-diagnostics-card 6/6, 022-dx-staff-lens 11/11, 022-dx-user-errors 21/21; 38/38 total.
tsc --noEmit: PASS — exit 0 with a fresh isolated incremental cache.

## Closed

| Task | What changed |
|---|---|
| T150 | New `src/components/staff/DiagnosticsCard.tsx`: plain-language name, status chip, value WITH its threshold, and only when not ok "What this means" / "What to do" + a copy-the-error button. Empty list renders "No data", never a green all-clear; the card summary takes the worst status. |
| T151 | Per-player "Errors today (UTC)" panel on the Player Command Sheet. Counts occurrences, not distinct errors, groups by `source::message`. See the T151 section below for the table decision and the caps. |
| T152 | The gold strip had no first-use explainer and no way back. Added one sentence (shown once, `ilwir.staff_lens_explained`, private-mode safe) and a "Back to member view" button. Pinned that `enabled = isStaff && killSwitchEnabled && optedIn` and that the hook asks the server (`getMyStaffStatus`), not a client flag. |
| T153 | Self-audit: no TODO, no duplicate status vocabulary (one `DiagnosticStatus` union), the card is the only new surface. |

## T151 — the ledger's blocker was wrong, and the obvious fix would have been worse

The blocker said: *"`client_errors` rows carry no user id today (the reporter stores route/message/context), so
the grouping key does not exist yet — this is a schema question (who is the user on a client error?) before it
is a UI question. Inventing a join would produce a wrong number on a member's profile, which is worse than no
card."*

The first clause is false. `client_errors.user_id` **exists** — it is written by `auth.uid()` on insert and by
`coalesce(excluded.user_id, client_errors.user_id)` on the dedupe upsert. So there is no schema question and
no reporter change; the column was there the whole time and the blocker stopped the lane from looking.

The second clause is the important one, and it is true — but it lands on the *other* table.

`client_errors` is a dedupe table. Its key is `source::message::normalisedStack`, which contains **no user**.
Two players hitting the same crash are the same row; the upsert keeps the first reporter's `user_id` and the
last reporter's `occurred_at`. So `user_id` on that table means "whoever happened to report first", not
"whose crash this is". Querying it by user produces exactly the wrong number the blocker feared: it would
show player A the first reporter's crashes and silently drop A's own, and a busy shared bug would attribute
one person's entire error history to whoever clicked first. A wrong number on a member's profile is worse
than no card — that part was right, and it is the reason the obvious fix (add `user_id` to the query) is
worse than nothing.

`client_error_occurrences` is the append-only twin: one row per crash, `user_id = auth.uid()`, indexed by
`ceo_user_idx`. That is the only honest per-player source, and it needs no migration or reporter change.
The first T151 implementation still needed a privacy correction: the reporter accepts arbitrary client text,
so its stored `source`, `message` and `route` values were not safe to return even though stack, context and
user-agent fields were not selected.

**What the panel does**
- Server fn `getPlayerErrorSummary` in `src/lib/admin-player-errors.functions.ts`, `requireSupabaseAuth` +
  `assertStaffRole(["admin","super_admin","moderator"])` before any data is touched.
- Reads at most 500 occurrences since UTC midnight for the one requested `userId`, and the guard is
  behavioural: a non-staff caller throws before a query is built.
- The query reads raw `source`, `message` and `route` only inside the staff-gated server function. Before
  returning the summary, exact allowlists map known source/message values to code-owned labels; unknown
  values become `client` and `Client error (details withheld)`. Routes retain only an allowlisted static root;
  query strings and dynamic segments are discarded, and unknown roots become `Other route`. The target
  `userId` is used only as a query filter and is not echoed in the result. The UI also replaces internal
  query-error text with generic retry copy.
- `groupErrorCauses` keys on the sanitized `source::message` and takes the route from the **most recent** occurrence. Route
  is deliberately *not* in the key: the same crash from `/sessions`, `/leagues` and `/` is one cause with
  volume 3, not three causes of 1 — splitting it is how a single bad deploy reads like three unrelated bugs.
- Prints `capped` above the list. A count that looks exact when it is a floor is the same lie in a different
  costume.
- The select carries no `stack`, `context`, `user_agent_summary` or `browser_instance_hash`, and a test scans
  every `.select(...)` in the module source to keep it that way. Row-level security on those tables is staff
  or self; this is defence in depth, not the access control.
- The corrective regression proves that an email, phone, target ID, arbitrary source, private route segment,
  query string and internal UI error message do not reach the summary or rendered tab. Before the allowlist
  correction, the regression failed on raw message/source/route output and the target ID echo.
- The empty state says the zero is **NOT proof** the player never hit an error: the reporter is best-effort,
  ad-blockers kill it, and a crash before the reporter loads leaves nothing.

**What was deliberately not built**: no stack rendering anywhere (`.stack`, `<pre>`, `.context` are all
banned by test), no PII in the returned summary or UI, no cross-player comparison, no "trend since yesterday"
— the occurrence table is not a time series yet and inventing a baseline from one day would be noise.

## REQUESTS to other lanes

- ~~**REQUEST to lane SEC**~~ — **RESOLVED, no action needed.** The premise was wrong: `client_errors.user_id`
  exists. It is simply not a usable per-user key (dedupe key is user-independent). The per-player view reads
  `client_error_occurrences.user_id` instead, so no reporter change and no privacy review is triggered:
  `context` is never selected, so no personal data leaves the row.
- ~~**REQUEST to lane UX**~~ — **RESOLVED `bb1144f28`.** The DiagnosticsCard is the natural home for lane SE's
  "Account changed while loading sessions" race note; that is committed on the SE lane as a typed
  `ActorChangedError` discard in `src/lib/session-query-actor.ts`. DX does not build a second card. UX should
  treat the DiagnosticsCard as the single surface if it picks this up in T080–T084.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: diagnostics are staff-only, never tiered. A defensible member-facing hook would be
  **"why is this slow?"** in the help sheet for Pro/Elite (a plain-language latency line), with Free/Plus
  seeing a generic retry. Proposal only.

## Blockers

- none.
