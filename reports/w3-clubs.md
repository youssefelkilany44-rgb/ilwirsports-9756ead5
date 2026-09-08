# Wave 3 — CLUBS + SESSIONS + FCM + EMAIL (Worker C)

Branch: `feat/w3-clubs` from canonical `923a44489`. Edits only in this worktree.
Anon probes: publishable key, read-only, counts/shapes only — no secrets printed,
no writes, no prod sends. No device work was possible here.

## Verdicts (evidence first)

### V1 — `clubs_read_failed` cause: QUERY-SHAPE (proven, live)

`src/lib/mcp/tools/find-clubs.ts` selected `primary_sport_id`. That column has
never existed in any migration — the column is `sport_id` (20260510100008).

Live probe 2026-09-08: `clubs?select=id,name,slug,city,primary_sport_id,member_count`
→ **400, code 42703** `column clubs.primary_sport_id does not exist`. Every
connector call with any input failed the same way, hence `clubs_read_failed`.
Not data. Not RLS. A wrong column name.

Fix (this branch): select `sport_id`; scope to `is_public = true AND
suspended = false`; resolve sport server-side via the sports table
(`resolveClubSportId`), honest empty when the sport does not exist, legacy
name-substring best-effort only when the lookup itself is unreachable.

### V2 — connector session-zero cause: STALE DATA + NULL EMBED (proven, live)

The connector's predicates are semantically correct (upcoming + public +
not-cancelled). The zero came from two compounding facts:

1. **All 24 public sessions are in the past.** Latest `start_at` 2026-09-03 <
   probe time 2026-09-08 → `start_at >= now` honestly matches nothing
   (`byStatus {"scheduled":18,"live":5,"completed":1}`, all past).
2. **The `sports(name,slug)` embed resolves to null** for callers that cannot
   read the sports table (`sport_id` set on every sampled row, `sports: null`).
   Any sport-filtered search post-filtered on that embed → guaranteed zero.

Root of (2): the sports anon read is absent in prod (`sports?select=id` → 200,
0 rows, while sessions demonstrably reference sports rows). Fix (this branch):
filter sport server-side on `sport_id` via lookup (`resolveSessionSportId`);
the embed is display-only now. Upcoming semantics kept — zero upcoming with
stale fixtures is the honest answer, documented in-code.

### V3 — clubs anon REST 200 + 0 rows: RLS (beyond reasonable doubt, not directly proven)

- Sessions control (24 rows, same key, same minute) proves the probe works.
- Sports must have rows (referenced by sessions) yet anon reads zero → RLS
  absence proven for one table from the same migration family.
- 105+ club URLs ship in the service-role sitemap; anon sees zero.
- Alternative (zero public clubs because `is_public = false` everywhere) is
  possible but requires every seeded + user club to be unlisted simultaneously.

NOT PROVEN: an authenticated read (no user JWT in this environment) would
separate "no public rows" from "policy missing" definitively. DRAFT prepared:
`supabase/drafts/20260908_w3_clubs_guest_directory.DRAFT.sql` — idempotent
anon restore for clubs+sports, safe before/after 20260907050000, never in
`supabase/migrations/`. Product note: `listClubs`/`listMyClubs`/`getClubDetail`
all sit behind `requireSupabaseAuth`, so guests currently have no in-app
directory even after the REST read is restored — owner decision whether the
server fns gain a guest path or the directory stays a REST-only surface.

## Journeys walked (code + tests, no device)

| Who | Clubs | Sessions |
|---|---|---|
| anon | Public preview only (`getClubPublicPreview`, service-role, listing columns); anon REST gated by RLS (currently dark, see V3) | Anon REST reads public sessions (24 rows live); session cards lose sport names while the sports read is dark |
| member | explore (community) / hubs (directory) / mine (`listMyClubs` minus auto-owner hub rows); join open instantly; request-only via `club_join_requests` queue; closed/not-recruiting refused; leave anytime | join/request/waitlist via `join_session` + capacity rule; approve/reject is a visibility gate, never attendance |
| owner/admin (club) | Captain/Vice-captain/Member vocabulary; `setClubJoinPolicy` (count-checked, staff-only); `decideJoinRequest` (atomic approve RPC); owner Danger Zone; delete owner-only | host gates on `sessions.host_id` before host surfaces mount; approve/reject + bulk atomic with audit |
| mod/admin (platform) | `has_role` admin paths; suspension columns never granted to anon | admin edit-events surface; FCM attempt aggregates |

Directory-vs-community: `listing_kind` (`community` = joinable chapters,
`directory` + NULL = the ~113 SEO hubs); the tab never mixes them again.
Join/request/invite/closed: open → instant; request → queue → staff decide →
RPC mints membership atomically; closed → refuse on both doors (this branch
adds the explicit `join_policy === "closed"` check in `joinClub` as a backstop
to the `clubs_sync_recruiting` trigger derivation); invite-only sessions share
via `/invite/<CODE>`, never the directory. Roles: owner/admin/member, one
vocabulary (`clubRoleLabel`). Chat isolation: session chat RLS-gated to
participants/host; club chat per-club channel + mutes + retention + blocked
filtering + moderation audit (no bodies stored); cross-club isolation via
`club_id`/`session_id` scoping on every read and write. Announcements:
owner-aware posting auth, per-announcement `club_announcement:<id>` dedupe,
members-only recipients.

DEFECT FOUND + FIXED (hardening): `joinClub` refused `is_recruiting = false`
and `join_policy = "request"` but not `join_policy = "closed"` outright —
safe today only because the trigger derives the flag. Now refuses `closed`
explicitly. Test-pinned.

## FCM — single-chain trace (code-verified, §§notify.server/fcm.server)

One push system: `fcm.server.ts` speaks FCM HTTP v1 directly. (The arena
service worker explicitly keeps FCM as sole root-scope owner — no second
system.) Chain: event → `notifyUsers`/`enqueueNotification` → per-user prefs
(`profiles_private.notif_<category>`, minimal-mode, critical set) →
`notification_history` record (unique partial index on
`(user_id, dedupe_key)`; re-invocations are silent no-ops) → `fcm_tokens`
lookup → `sendFcmMessage` (batched 20) → receipt in
`push_dispatch_attempts` (token tail only, never the token) +
`notification_history.status = failed` on failure → invalid tokens pruned →
click carries `notificationId` + deep-link `url` (`/sessions/:id`,
`/clubs/:clubId`, …). Neither entry point throws into business logic;
failures land in `client_errors` source `notify`.

City Signal (`broadcastNewSession`): tier gate (Plus/Pro/Elite + admin) → KL
quiet-hours 22:00–08:00 → city-scoped ladder city+sport → city → **nothing**
(fail-closed, no global tier) → dedupe + host-exclude + cap 500 → per-recipient
24h cap 3/24h read from the same history rows it writes (`session_broadcast:<sessionId>`)
→ `nearby` category (opt-out respected) → fire-and-forget. Attribution:
`source`, `dedupeKey` convention, attempt rows. PHYSICAL_DEVICE: no device has
received anything from this environment — delivery, receipt, and click are
code-verified only, labeled accordingly.

## Email / announcement lifecycle (fixtures only, never prod-send)

Single-domain: everything via `lovable` from `updates.ilwirsports.app`
(pinned by `assertRouting` + `email-single-domain-guard` tests). Lifecycle:
guest-welcome (idempotent `guest-welcome:<orderId>`, 60s throttle), session
emails (per-recipient dispatch rows, suppression + minimal-mode + quiet-hours
per recipient), order/payment/invite templates, admin announcements through
the campaign status machine (draft → queued → sending → sent|failed, terminal
states immutable). Blank-audience fail-closed: `validateBroadcastAudience`
rejects `{}`/empty-arrays/false-flags (already enforced); this branch extends
tests to the transactional paths — empty `userIds` → ok with zero sends
across sessions/clubs/nearby/general fixtures, blank-ish ids dropped before
prefs/history/FCM, lifecycle templates pinned transactional, registry audit
(no `everyone`/`all users` recipient; every reminder/order/club event carries
an explicit recipient + dedupe prefix), reminders survive minimal mode.

## Files changed

- `src/lib/mcp/tools/find-clubs.ts` — column fix, public scope, server-side sport
- `src/lib/mcp/tools/find-sessions.ts` — server-side sport_id, embed display-only
- `src/lib/sport-match.ts` — NEW pure sport matcher shared by both connectors
- `src/lib/clubs.functions.ts` — explicit closed-policy refusal in `joinClub`
- `src/test/w3-clubs-connector-shape.test.ts` — NEW (16 tests, verdict pins)
- `src/test/w3-clubs-email-fail-closed.test.ts` — NEW (27 tests, fixtures only)
- `supabase/drafts/20260908_w3_clubs_guest_directory.DRAFT.sql` — NEW draft
- `reports/w3-clubs.md` — this file

Shared files: none touched (the `_`-prefix helper convention is why the
matcher lives in `src/lib/`, not `tools/`). No payments, competition, sitemap,
or adsense contact.

## Tests

- New: 16 + 27 pass.
- Focused neighbouring: broadcast (audience/tier/frequency/zero-drop),
  club-discovery, clubs-authorization, club-join-requests, MCP registry +
  boundary + capability guards — **150/150 across 13 files**.
- `npm run typecheck` (with repo `pretypecheck` regen): **0 errors**.
- No full suite (per scope). No prod sends, no writes, no device.

## NOT PROVEN / NOT DONE

- PHYSICAL_DEVICE: FCM delivery/receipt/click need a real device + configured
  service account; code path only.
- Authenticated connector reads (no user JWT here): expected healthy via
  authenticated RLS, but unmeasured — re-run probes with a member token.
- Clubs anon zero: RLS vs all-unlisted needs one authenticated read or the
  §1 before-picture at apply time.
- Owner applies: draft review + apply, Publish, guest directory UX decision
  (server-fn guest path vs REST-only), HitPay sandbox/live (other lane).
- `node_modules` in this worktree is a junction to the recovery worktree's
  install (same machine, same base) — test-only convenience, untracked, not
  committed.

## Integration notes for the converging agent

- Safe to merge: connector changes are additive (new resolver + stricter
  scope); `joinClub` only adds a refusal; no schema, no RLS, no migration
  touched. Draft is inert until applied.
- After owner applies EITHER 20260907050000 OR the W3 draft: re-run the six
  anon probes (commands in commit message); expect sports > 0 rows, clubs ≥ 0
  with public rows visible, session embeds resolving.
- Watch: `find_*` sport lookup reads up to 200 sports rows per call — fine at
  current catalogue size; revisit if sports grows 10×.
