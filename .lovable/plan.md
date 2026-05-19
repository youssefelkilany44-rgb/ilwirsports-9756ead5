# ILWIR Smart Notification & Broadcast Ecosystem

This is a large system. I'll ship it in focused slices so each lands cleanly, is testable, and matches the "No Ego. Just ILWIR." tone. Below is the full plan; I'll implement **Slice 1 first** after you approve, then continue slice-by-slice.

---

## Architecture

Three independent systems on top of the existing `notifications` table:

```text
┌──────────────────────────┐   ┌──────────────────────────┐   ┌──────────────────────────┐
│ 1. Smart Session Notifs  │   │ 2. Host Operations       │   │ 3. Admin Broadcast       │
│   (system-triggered)     │   │   (templated, rate-cap)  │   │   (targeted, scheduled)  │
└──────────┬───────────────┘   └──────────┬───────────────┘   └──────────┬───────────────┘
           │                              │                              │
           └──────────────┬───────────────┴──────────────┬───────────────┘
                          ▼                              ▼
                 notification_deliveries        notification_prefs_v2
                 (dedupe + fatigue ledger)      (per-channel + minimal mode)
                          │
                          ▼
                 public.notifications  ──▶ realtime ──▶ in-app toast + /notifications
```

### New tables
- `notification_deliveries` — ledger of every push (user_id, category, priority, key, sent_at, opened_at). Powers fatigue, dedupe, and engagement decay.
- `notification_templates` — premium ILWIR copy library (16 host templates + system templates) with tone + locale variants.
- `broadcast_campaigns` — admin broadcasts: title, body, cta, deep_link, audience filter (jsonb), schedule_at, timezone_mode, ab_variant.
- `broadcast_recipients` — per-user materialized targets per campaign (status: queued/sent/skipped/opened).
- Extend `profiles_private` with: `notif_minimal_mode`, `notif_digest_mode`, `notif_quiet_hours_start/end`, `notif_engagement_score`, `notif_last_ignored_streak`.

### Core service: `src/lib/notify.server.ts`
Single `enqueueNotification({ userId, category, priority, dedupKey, title, body, link, payload })` that:
1. Checks user prefs for that category + minimal/digest mode.
2. Checks quiet hours (local TZ via `profiles.timezone`).
3. Checks fatigue caps (max 2 promo/day, max 1 admin/day, 3h cooldown, dedupe by `dedupKey`).
4. Suppresses if `notif_last_ignored_streak >= 5` for low-priority categories.
5. Inserts into `notifications` + `notification_deliveries`. Returns `{ sent, skipped, reason }`.

All three systems call this — never write to `notifications` directly anymore.

---

## Slices

### Slice 1 — Foundation: prefs, deliveries ledger, central `notify()` service
- Migration: `notification_deliveries`, prefs columns, `notification_categories` enum.
- `src/lib/notify.server.ts` + tests for fatigue/quiet-hours/dedupe.
- Backfill: wire existing senders (weather alerts, MVP awards) to use it.
- Extend `/settings/notifications` with Minimal Mode, Digest Mode, Quiet Hours picker.
- Tests: cap enforcement, quiet-hours suppression, ignored-streak decay.

### Slice 2 — Smart Session Notifications
- Cron route `/api/public/hooks/session-reminders` (pg_cron every 5 min).
- 24h / 3h / 45m / live-start reminders with smart suppression if user opened session recently.
- Sport-tone variants (football competitive, padel social, deen calm).
- Region/timezone aware send windows.

### Slice 3 — Host Operations (templated)
- `notification_templates` seeded with the 16 ILWIR host pushes you listed.
- Server fn `sendHostTemplate({ sessionId, templateKey, vars })` — host-only, RLS-checked, rate-capped (max 4/session, 10-min cooldown).
- Host UI in session detail: "Notify participants" sheet → template picker → preview → send.
- Each template fans out via the central `notify()` so global caps apply.

### Slice 4 — Admin Broadcast Center
- `broadcast_campaigns` + `broadcast_recipients` tables (admin-only RLS via `has_role`).
- Audience builder: country, city, sport, language, engagement tier, premium, hosts, inactive.
- Audience-size preview (server fn, count only — no PII).
- Scheduling (immediate / scheduled / per-timezone "9am local"), A/B variant split.
- "Send test to me" button.
- Cron processor `/api/public/hooks/broadcast-dispatch` — pops due campaigns, materializes recipients, calls central `notify()` with category=`admin_broadcast`.
- Admin route `/admin/broadcasts` — list, create, analytics (sent / opened / CTR).

### Slice 5 — Premium Notification Center UI
- Redesign `/notifications` route into cinematic AMOLED feed: grouped by day, glass cards, emerald glow for high-priority, gold for MVP/achievements, breathing animation on unread.
- Per-row deep-link routing (always lands on entity page, never home).
- Mark-as-read + open tracking → updates `notification_deliveries.opened_at` (feeds engagement score).
- Empty state already exists; refresh with new tone.

### Slice 6 — Deep-link safety + analytics
- `resolveDeepLink(link)` whitelist so payloads can never point off-app or to private resources.
- Lightweight analytics view in admin: pushes/day, open rate by category, fatigue events, top-suppressed reasons.

---

## Technical notes
- Central service lives in `src/lib/notify.server.ts` (server-only); thin `src/lib/notify.functions.ts` wraps `createServerFn`.
- Pref reads cached per request to avoid N+1 on broadcast fan-out (batched in/out).
- Fatigue counters computed via `count(*) from notification_deliveries where user_id=$1 and sent_at > now() - interval '24h'` — indexed on `(user_id, sent_at)`.
- pg_cron jobs use existing `/api/public/hooks/*` pattern with `apikey` header.
- All copy goes through `notification_templates` so we can iterate tone without code changes.
- Realtime + toast hook (`useRealtimeNotifications`) stays as-is — already wired.

---

## Confirm to proceed
I'll start with **Slice 1 (Foundation)** which unlocks every other slice. Reply "go" or tell me to reorder/drop slices.