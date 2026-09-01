# Phase 9 audit: seasons, tournaments, staff controls, notifications

Date: 2026-09-01
Scope: source audit only. I read the season-close readiness module, both season
close handlers, the admin and organizer league surfaces, tournament creation,
registration, bracket generation and score completion, staff permissions and
mutations, the staff order/session surfaces, the HitPay webhook/idempotency path,
the notification server path, the scheduled session-reminder route, and the
quiet-hours migration. This is not live-database, deployed-browser, payment,
FCM, or cron execution evidence.

Taxonomy

- complete: the inspected source implements the stated behavior at this boundary.
- partial: a meaningful path exists, but at least one required leg is absent or
  unsafe.
- broken: the inspected path contradicts the requirement or cannot complete the
  promised operation.
- duplicated: the same responsibility exists in multiple paths without one
  clearly shared owner; this is recorded as a maintenance/idempotency risk.
- missing: no implementation was found in the inspected source.
- unverified: the source refers to a dependency or requires live evidence that
  this workspace cannot establish. Unverified is not treated as complete.

## 1. Seasons, standings, and playoffs

| Area | Verdict | Evidence and finding |
|---|---|---|
| Readiness checklist | complete | `src/lib/season-close-readiness.functions.ts:41-98` computes end-date, unplayed fixtures, disputed sheets, unconfirmed sheets, and unpaid teams; `:101-109` exposes the authenticated read. |
| Manual close authorization | partial | `src/lib/leagues.functions.ts:744-771` authorizes an organizer or admin before close, and `src/lib/flex-leagues.functions.ts:1140-1152` does the equivalent. The admin surface has the checklist/override path (`src/routes/admin.leagues.$leagueId.tsx:206-232,321-419`), but the organizer console close surface (`src/routes/leagues.$leagueId.console.tsx:117-143`) does not show the same readiness gate or typed override flow. |
| Team-league close | complete | `src/lib/leagues.functions.ts:773-782` returns the existing tournament rather than duplicating it; `:790-810` filters confirmed teams and sorts PTS, goal difference, then goals scored; `:812-835` creates the playoff before marking the season completed. |
| Flex-league close | partial | `src/lib/flex-leagues.functions.ts:1154-1168` has an existing-final guard and `:1204-1230` creates the Finals before completing the season. However, its standings source is `flex_standings` (`:1170-1175`) and its qualifier model is player/division-specific (`:1193-1202`); no shared close contract proves parity with team leagues. |
| Admin close dispatch | broken | `src/routes/admin.leagues.$leagueId.tsx:165` wires the SeasonRow close action to `closeFlexSeason` for every displayed league. A team league therefore enters the flex-only `flex_standings` path (`src/lib/flex-leagues.functions.ts:1170-1175`) instead of `closeLeagueSeason`. The organizer console uses the team-league handler separately (`src/routes/leagues.$leagueId.console.tsx:34,86`). |
| Scheduled automatic processing | missing | The inspected scheduled migration `supabase/migrations/20260614082759_3b808a61-027e-4f44-8a7e-56e5bd834d1a.sql:35-229` contains scheduled notification jobs, not a season-close job. No `cron.schedule` season-close path was found in the inspected migration set. FR-080 therefore has manual code but no confirmed automatic close trigger. |
| Retry after failure | partial | Both close handlers leave the season open until tournament creation succeeds (`src/lib/leagues.functions.ts:831-835`; `src/lib/flex-leagues.functions.ts:1226-1230`), which makes a second attempt possible. There is no separately named staff retry/queue boundary, and the admin dispatch defect can route the retry to the wrong handler. |
| Close notification | partial | Team-league qualifiers are notified in `src/lib/leagues.functions.ts:862-880`; flex qualifiers use `notifySafe` and a season dedupe key in `src/lib/flex-leagues.functions.ts:1269-1281`. Delivery is best-effort and no automatic season-close job is present, so trigger-count and delivery behavior are not live-verified. |
| Close implementation | duplicated | Team and flex close logic independently implement authorization, existing-final guards, seeding, season completion, and notifications (`src/lib/leagues.functions.ts:744-894`; `src/lib/flex-leagues.functions.ts:1139-1284`). This is appropriate for different standings models but duplicates the idempotency/notification responsibility and has already allowed dispatch drift. |
| Qualification/tie-breaker visibility | unverified | The server sort order is visible in `src/lib/leagues.functions.ts:798-808`, and readiness data is available in `src/lib/season-close-readiness.functions.ts:21-33`. I did not verify every competitor-facing standings/qualification surface, so the FR-083/FR-084 user-facing claim remains unverified. |

## 2. Tournaments

| Area | Verdict | Evidence and finding |
|---|---|---|
| Creation authorization | complete | `src/lib/tournaments.functions.ts:6-31` requires authenticated access and `assertCanOrganize` before inserting; it records `club_id`, creator, format, dates, fee, and open status at `:32-49`. |
| League-playoff origin linkage | partial | Both close handlers create a tournament with `league_season_id` (`src/lib/leagues.functions.ts:812-828`; `src/lib/flex-leagues.functions.ts:1204-1223`). Direct creation has no origin discriminator beyond nullable fields (`src/lib/tournaments.functions.ts:6-21,32-49`), and the inspected source does not establish a single explicit origin enum or a direct-registration value. FR-090 is therefore only partly evidenced. |
| Registration | partial | `src/lib/tournaments.functions.ts:99-137` validates open status/capacity and inserts a team, but `registerTeam` accepts a caller-supplied nullable `club_id` (`:104-107,125-133`) without the audited claim/approval chain required by Principle XII. |
| Bracket generation first run | complete | `src/lib/tournaments.functions.ts:156-197` authorizes the owner/club admin, requires at least two teams, and chooses the format-specific bracket generation. |
| Bracket regeneration | broken against FR-091 | `src/lib/tournaments.functions.ts:199-219` deletes the entire existing bracket, including progression data, then rebuilds it. It refuses by default when played matches exist (`:204-217`), but `replace_completed: true` deliberately permits destruction and restart (`:161-166,212-216`). This is not the required unconditional refuse-to-run-twice behavior. |
| Match progression | partial | `src/lib/tournaments.functions.ts:328-355` records scores and completes the tournament when no matches remain; it rejects ties in single elimination (`:310-324`). I found no separately named `advanceTournament`, `advance_round`, or `advanceBracket` function in the inspected `src/lib` search, so next-match advancement and winner propagation are unverified rather than claimed complete. |
| Score disputes | missing | The inspected tournament server functions contain score entry and completion (`src/lib/tournaments.functions.ts:295-355`) but no dispute submission, staff resolution, or audited decision endpoint was found. The FR-092 resolution path is not evidenced. |
| Tournament notifications | partial | Club-published notification exists (`src/lib/tournaments.functions.ts:63-97`) and completion invokes a champion celebration path (`:345-369`), but the inspected source does not prove an end-to-end, deduplicated notification for every tournament transition. |
| Feature-flag alignment | partial / unverified live state | Client defaults are enabled in `src/lib/feature-flags.tsx:71-80` and the default test pins the expected seed (`src/test/feature-flag-defaults.test.ts:62-71`). The live `feature_flags` table was not queried, so FR-093 remains unverified for production. |

## 3. Staff controls and recovery

| Area | Verdict | Evidence and finding |
|---|---|---|
| Permission matrix | complete | `src/lib/staff-lens.functions.ts:6-22,76-113` defines role-derived permissions; `:120-150` loads role checks and the kill switch. The source maps extra staff roles explicitly at `:24-73`. |
| Kill switch | partial | The status path returns a kill-switch state (`src/lib/staff-lens.functions.ts:145-185`), and the admin flip function is present immediately after `:190`. The source comment says missing/error defaults to enabled (`:145-148`); that is intentional fail-open behavior for a kill switch but has not been live-tested. |
| Void and force-confirm | complete | `src/lib/staff-surfaces.functions.ts:159-219` and `:221-267` require permission, read before state, mutate the target, read after state, and write an admin audit with reason. The optional standings recompute is separately noted below. |
| Refund visibility | complete for visibility, not execution | `src/lib/staff-surfaces.functions.ts:271-310` exposes staff order detail and related webhook events. `:313-360` authorizes refund initiation, captures before/after, and audits the status change. |
| Refund execution | missing | `src/lib/staff-surfaces.functions.ts:330-337` only changes the order to `pending_refund` and says the actual HitPay call is delegated to an existing worker “if present.” No verified worker or completion callback was read. FR-033's refund leg is not complete. |
| Session cancellation | partial | `src/lib/staff-surfaces.functions.ts:447-468` uses `canSuspend` to authorize cancellation, rather than a dedicated cancellation capability; it then notifies joined participants (`:470-489`) and audits before/after (`:491-512`). The action works in the inspected path, but the permission mapping is semantically indirect. |
| Participant kick | complete | `src/lib/staff-surfaces.functions.ts:515-560` requires permission, reads before, deletes, and records an audited reason and affected record. |
| Notification impact before confirmation | broken against FR-100 | Sensitive mutations perform the database write before the notification attempt: cancellation writes at `src/lib/staff-surfaces.functions.ts:464-468`, then notifies at `:470-489`; the audit follows at `:491-510`. The source therefore does not capture/preview notification impact before commit. |
| Recompute dependency | unverified | Void-match calls `recompute_flex_standings` through an untyped RPC inside a catch (`src/lib/staff-surfaces.functions.ts:183-195`). The generated database types do not expose that function in the inspected types, so its existence and correctness require owner/database verification. |
| Full US14 reachability | unverified | The server actions were read, but I did not verify every recovery has a reachable staff-interface control or browser path. Under Principle IX this cannot be reported complete from server functions alone. |

## 4. Notifications and reliability

| Area | Verdict | Evidence and finding |
|---|---|---|
| Quiet hours in Kuala Lumpur time | complete at RPC source level | `supabase/migrations/20260823150000_notification_quiet_hours_kl_default.sql:68-89` uses `COALESCE(..., 'Asia/Kuala_Lumpur')`, converts `_now` with `AT TIME ZONE`, and records `quiet_hours` skips. This is source/database-definition evidence, not live delivery evidence. |
| Preference and safety filters | complete at source level | `src/lib/notify.server.ts:340-360` handles preference filtering, and `:362-415` inserts deduplicated history before FCM. The same function records failures and stops when history cannot be written (`:410-415`). |
| Notification dedupe | complete at source level | `src/lib/notify.server.ts:376-407` uses the unique `(user_id,dedupe_key)` conflict path and returns “all deduped” without sending again. The DB uniqueness and live behavior remain unverified. |
| Scheduled session reminders | complete at route source level | `src/routes/api/public/hooks/session-reminders.ts:144-179` selects windows and active joined participants; `:211-275` targets the correct RSVP buckets, uses per-session/window dedupe keys (`:241-260`), and links to the session. The scheduler invocation itself was not run in this workspace. |
| Quiet-hour/dedupe interaction | partial | The reminder route delegates to `enqueueNotification` (`src/routes/api/public/hooks/session-reminders.ts:252-272`), and the RPC applies quiet hours/dedupe (`supabase/migrations/20260823150000_notification_quiet_hours_kl_default.sql:56-89`). The route-level source is coherent, but no live timezone boundary test or actual push was performed. |
| Failed webhook retry | partial | The HitPay route records HMAC/idempotency handling before settlement (read in `src/routes/api.public.webhooks.hitpay.ts:117-160` and the shared `src/lib/hitpay-idempotency.server.ts:25-30`), while staff can inspect webhook events (`src/lib/staff-surfaces.functions.ts:271-310`). No staff retry action was found in the inspected surfaces. FR-035 visibility exists; retryability is missing/unverified. |
| FCM delivery | unverified | The sender records failed history IDs and sends batched FCM (`src/lib/notify.server.ts:497-519`), but no real device, provider, or notification delivery was exercised. |
| Automatic season-close notification | missing | The close handlers notify when manually called (`src/lib/leagues.functions.ts:862-880`; `src/lib/flex-leagues.functions.ts:1269-1281`), but the inspected scheduled migration has no season-close job. The automatic notification path required by FR-080/FR-081 is absent. |

## 5. Cross-flow conclusions

1. The highest-severity broken path is admin season dispatch: one admin route
   sends every season through the flex close handler, while team and flex seasons
   have different standings models (`src/routes/admin.leagues.$leagueId.tsx:165`;
   `src/lib/flex-leagues.functions.ts:1170-1175`).
2. Season close is manually idempotent in both handlers, but automatic scheduling
   is missing. A database trigger, scheduled job, or retry queue must be specified
   before claiming FR-080 complete.
3. Tournament bracket generation is guarded against accidental regeneration only
   when played matches exist; the explicit `replace_completed` escape hatch violates
   the literal refuse-twice requirement and must be resolved by product decision,
   not hidden behind the UI.
4. Staff mutations are auditable in the inspected paths, but notification impact is
   best-effort and after commit. Refund execution and webhook retry are not complete
   from this repository evidence.
5. Notification quiet-hours and dedupe logic are substantially implemented in source,
   but live timezone, scheduler, provider, and device behavior remain unverified.
6. The audit did not read `organizerResolveDispute`, every roster-lock path, or every
   staff route/component. Those are explicitly unverified, not complete.

## Audit blockers and owner evidence still required

- Run the §12 FK diagnostic before the conditional M1 migration.
- Verify the live `feature_flags` rows for `tournaments` and `clubs`.
- Verify the published commit separately from this branch.
- Exercise a sandbox HitPay payment/refund/retry cycle.
- Exercise one real notification across the Kuala Lumpur quiet-hours boundary.
- Confirm whether a payments-admin refund worker and `recompute_flex_standings`
  RPC exist in the target database.
- Read and audit the remaining organizer dispute and roster-lock paths before
  converting their entries from unverified to another verdict.
