# Wave 1 Clubs Checkpoint

## DID

- Session Signal retry now passes the existing platform-admin decision into `broadcastNewSession`.
- Chat message moderation now verifies that the target message channel belongs to the requested club before mutation.
- City Signal labels candidate reach and notification-history rows without claiming physical device receipt.
- Added handler-import tests with database/provider doubles and guest, member, owner, admin, and outsider controls.

## TESTS

- Focused Vitest regression command: 10 files, 65 tests passed.
- TypeScript check was started but interrupted at the integration checkpoint before an exit result.

## PROOF GAPS

- No live Supabase, RLS, browser, deployed, provider, email, FCM, or physical-device proof.
- Notification-history rows and provider-accepted attempts are not proof that a device received or displayed a push.
- `session-broadcast.server.ts` remains read-only; its provider-side outcome and zero-recipient semantics need root review.

---

# Wave 2 Clubs/Sessions/Comms Convergence (Worker C, 2026-09-08)

Worktree: `D:\app\ilwirsports2\_codex_work\ilwir-wave2-clubs`
Branch: `feat/wave2-clubs`, base `6bd185098` (canonical SHA, detached worktree, own edits only).

## DID

- `reportClubChatMessage` now verifies the reported message's channel belongs to
  the reported club (same guard `deleteClubChatMessage` already had) and rejects
  already-removed messages. A member of club A can no longer file moderation
  reports against club B's private conversation. (`src/lib/club-chat.functions.ts`)
- `muteClubMember` can no longer mute the club owner (by `clubs.owner_id` or by
  owner member-role), cannot self-mute, and requires the target to hold a
  membership row in the club. All three refuse before any mute write.
- Admin Broadcast Center (`createBroadcast`) now requires `confirmMassSend: true`
  for `audience.everyone` — enforced server-side before any
  `notification_campaigns` row exists, so a forged request cannot skip the
  confirm step. Blank audiences stay rejected by `validateBroadcastAudience`.
- `/admin/announcements` composer now runs estimate + preview + confirm for mass
  sends: the live `previewAudience` count is shown, the first tap on Send/Schedule
  arms an amber confirm panel naming the recipient estimate, the second tap sends
  with `confirmMassSend: true`. Re-picking the audience disarms. A blank audience
  disables submit with an inline hint instead of failing at the server toast.
- New `src/test/wave2-clubs-comms.test.ts`: 13 handler tests with
  database doubles (report isolation ×4, mute guards ×5, mass-send confirm ×4).

## VERIFIED, NO CHANGE (read-only trace)

- Club doors: `joinClub` gates `is_recruiting=false` + `join_policy=request`;
  `requestToJoinClub` rejects closed/non-recruiting and open-policy clubs;
  `setClubJoinPolicy`/`decideJoinRequest` fail closed on exact counts, approval via
  atomic `approve_club_join_request` RPC. `member_count` kept by DB trigger
  (`20260510145948`). Owner transfer via atomic `transfer_club_ownership` RPC;
  `updateMemberRole`/`removeClubMember` guard the owner role with exact counts;
  `postAnnouncement` authorises via `canPostClubAnnouncement` (owner-aware,
  directory hubs rejected); `deleteAnnouncement` fails closed on zero-count RLS
  no-op. Directory vs user club separated by `listing_kind` in creation allowance
  (`createClub` counts community only), join notify, `listMyClubs`, and posting.
  Club delete has a typed exact-name confirm (`club-danger-zone.test.tsx`) plus
  owner-only fail-closed server delete with audit. No club archive mutation
  exists (admin `suspended` flag is separate) — nothing to guard.
- Sessions: join/approval/waitlist promotion (`promote_next_waitlist_player` RPC),
  QR check-in route, session chat/DM, reminders hook, host-cancels-with-broadcast,
  host email quota/caps/delivery (`sendSessionEmail`, `getSessionEmailQuota`,
  `getSessionEmailDelivery`), and `CitySignalCard` rendered on the host route with
  audience/frequency-cap/last-send status and dedupe-safe retry. No dead-button
  change made — host actions route through existing gated server fns.
- FCM chain traced, single system, no second push built: permission
  (`requestPushPermission`, `bootFcmAfterAuth` silent refresh) → `getToken` with
  VAPID (`FIREBASE_VAPID_PUBLIC_KEY` via `/api/public/firebase-config`) +
  `/firebase-messaging-sw.js` → upsert `fcm_tokens` on token conflict +
  `last_seen_at` → fan-out per user across devices in `notifyUsers` /
  `pushEnqueuedToDevices` → prefs (`profiles_private.notif_*`, minimal mode,
  critical bypass) → dedupe via `(user_id, dedupe_key)` partial unique index →
  invalid-token cleanup on send failure → click deep link (`fcm_options.link` +
  `data.url`, foreground toast Open action, SW `notificationclick`) → opens/clicks
  back into `notification_history` (read by `summarizeSignalDelivery`). Quiet
  hours + per-recipient frequency cap enforced on the enqueue/RPC path and the
  city broadcast gates (tier, KL 22:00–08:00, cap 500, 3/day).
- Campaign lifecycle stays `draft/queued/sending/sent/failed/cancelled`: `status`
  is a Postgres enum (`broadcast_status`) so a `partial` state would need an
  owner-applied migration; `sent_count`/`skipped_count` already give the partial
  picture and are rendered per campaign. Proposed only, not built.

## TESTS

- `bunx vitest run --project unit src/test/wave2-clubs-comms.test.ts
  src/test/wave1-clubs-handlers.test.ts src/test/broadcast-audience-lifecycle.test.ts
  src/test/session-signal-status.test.ts` → **4 files, 40 passed, 0 failed**
  (13 new). No test weakened.
- `bunx tsc --noEmit` → 5 errors, all pre-existing at base `6bd185098`
  (verified identical with changes stashed): missing generated
  `src/generated/repo-info` (needs `gen:repo-info`, whose hook needs bash,
  absent on this Windows host) + implicit-any in untouched
  `wave1-adsense-readiness.test.ts`. Zero errors in changed files.
- Note: fresh worktree needed `bun install --frozen-lockfile` (1408 packages);
  repo `vitest.workspace.ts` storybook plugin resolves only after install.

## PROOF GAPS (unchanged class)

- STATIC + UNIT only. No live Supabase/RLS execution, migration apply, browser
  flow, provider send, email delivery, FCM device receipt, or deploy.
- `sendBroadcastNow` on pre-existing `everyone` drafts cannot distinguish
  confirmed from unconfirmed without a schema change (proposed only).
- Fixtures only — no production audience was touched.
