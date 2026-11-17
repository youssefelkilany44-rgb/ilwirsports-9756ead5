# Spec 036 R189 — recurring promise not backed by generated sessions

## Assessment
**Verified production incident, 18 Nov 2026 MYT.** /sessions/ac41c1ef-5a9a-4524-9087-c55d52cefe61 (Sun 15 Nov, 13:45–16:00 MYT) has status=scheduled, recurrence_rule=FREQ=WEEKLY, no parent_session_id and zero children. Session history shows title/time edits, player RSVPs and no documented host cancellation. Current source lists an eight-occurrence series, yet its session chips display WEEKLY when only the rule exists.

## Evidence and cause
- Of six recurrence roots in production, five have ZERO child sessions. RSX weekly root 30c9cb07-23c9-4f59-bd32-a86fab4c4302 has seven.
- createSessionCore commits the parent, then invokes `create_session_series` for seven children in one database transaction. It records `series_status` failed/unknown but leaves the WEEKLY rule on its created parent and never replays a confirmed failure.
- The Sunday host has no active membership entry; Free cap is two future noncancelled sessions. PostgreSQL `enforce_free_host_session_cap` raises when a third future insert is attempted. The 7-child atomic series rolls back. In this case no second event remains. Precise original creation error receipt is unavailable, so this is a high-confidence root cause inferred from confirmed code, trigger and facts.
- The web Manage Session editor saves recurrence_rule without generating children; no independent recurrence cron. The existing module creates a maximum eight occurrences, **not indefinite recurrence**.
- /sessions PremiumSessionCard truncates event titles to one line; full team names become invisible on mobile.
- MCP `host_create_session` and `host_session_options` lacked recurrence even though web wizard has daily/weekly/biweekly/monthly. MCP creation also omitted the saved row's series_status; it could falsely say success. `host_edit_session` still cannot edit recurrence. All connected ILWIR MCP calls, including echo, failed internally on 18 Nov; tool availability is a separate service fault.

## Safe release scope
1. R189 title display: full host-authored title, responsive wraps, no invented name.
2. R189 MCP create: accept same bounded recurrence values as wizard and bind to confirmation fingerprint; surface post-commit series_status as a separate warning, no fake successful series. Options expose recurrence.
3. Regression static tests; protect no duplicate create or money/customer changes. No live session backfill.
4. **SEPARATE UNSOLVED BACKEND:** recurring scheduler/replenishment must enforce Free active limit and paid tiers, preserve payment QR ownership, avoid stale title dates, treat cancelled roots as ended, have idempotent retries with correct lineage and notifications, and obtain host consent before reactivating previously concluded real paid sessions. Extend web Manage Session editor to series generation and MCP edit with equivalent previews. Never weaken cap or silently create paid matches.

## Safety
Do not mutate already finished roster, charge members, make sandbox renewals live, or rewrite owner-authored titles/dates. Do not claim WEEKLY means future slots actually exist until series receipts exist. No production DB writes included in this PR.
