## Goal

Ship the complete FCM notification system end-to-end across user prefs, admin campaign authoring, deep-link QA, delivery monitoring, and scheduled-send infrastructure.

## What I'll build

### 1. User notification preferences screen (`/settings/notification-preferences`)
- New route, separate from existing `settings.notifications.tsx` (which is the push-subscribe + history view).
- Category toggles bound to existing `profiles_private` columns: `notif_sessions`, `notif_clubs`, `notif_messages`, `notif_mentions`, `notif_nearby`, `notif_silent_prayer`, `notif_drops`, `notif_achievements`.
- `notif_minimal_mode` and `notif_digest_mode` master switches.
- Quiet-hours (`notif_quiet_start` / `notif_quiet_end`) picker.
- Saved via existing RLS-protected upsert on `profiles_private` from the browser client.

### 2. Admin Campaign Center (`/admin/notifications/campaigns`)
Separate from Deep Link Testing Center. Features:
- Audience builder: `all`, `tokens` (manual user picker), `topic`, `countries`, `cities`, `clubs`, `tournament_participants`, `custom_segment` (saved query). Stored as `audience: jsonb` discriminated union.
- Category targeting (matches user-pref columns) — drives preference filtering in dispatcher.
- Schedule: immediate or `scheduled_at`.
- Deep-link `url` field (validated against allowlist of internal routes or absolute URL).
- Image / icon URL.
- Firebase config validation banner: calls a new `getFcmConfigStatus` server fn that checks `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_VAPID_PUBLIC_KEY`, project ID. Form disables "Send now" but allows "Save draft / queue" when incomplete.
- Audience preview count (server fn that resolves the audience to a user-count without sending).
- Campaign list with edit / cancel / duplicate.

### 3. Admin Deep Link Testing Center (`/admin/notifications/deep-link-tester`)
- Target type selector: sessions, clubs, tournaments, chats, deen, store, profile, notifications.
- Record picker per type (server fn that lists 50 most-recent records of that entity).
- Live deep-link preview: shows resolved internal route (e.g. `/session/<slug>`).
- "Open locally" button (uses `useNavigate` to test routing in-browser).
- "Send push to current device" button (server fn that issues a single-token FCM with the deep-link).
- Test-history table per admin user: sent / delivered / clicked / opened / resolved-route / failed events.
- New table `deep_link_test_events` (admin-only RLS) capturing every event.

### 4. Admin Diagnostics screen (`/admin/notifications/diagnostics`)
Admin-only. Shows:
- Current FCM token (from local state)
- Installation state (`display-mode: standalone`, Capacitor platform)
- Platform / UA
- `Notification.permission`
- Service worker registration + scope + state
- Firebase config status (from same server fn as #2)
- Latest 20 deep-link test events for current admin.

### 5. Admin Delivery Monitoring Dashboard (`/admin/notifications/monitoring`)
- Per-campaign rows: title, sent/delivered/opened/clicked/failed, open rate, click rate, status, scheduled vs sent time.
- Derived from `push_campaigns` aggregates with cross-check against `notification_history` (one server fn returns reconciled stats).
- Sparkline of last-24h sends (server fn aggregating `notification_history.delivered_at`).
- Failure inspector: lists `notification_history` rows where `status != 'delivered'`.

### 6. Scheduled send infrastructure
- New `/api/public/hooks/dispatch-scheduled-campaigns` route (anon-key authenticated). Picks campaigns where `status='scheduled'` AND `scheduled_at <= now()`, marks them `sending`, then runs the existing dispatch pipeline.
- pg_cron job: every minute → calls the route with `apikey: <anon>` header.

### 7. Automated deep-link route verification
- New `src/lib/deep-link.ts` with `resolveDeepLink(target: { type, id })` returning the canonical app route.
- Vitest unit tests under `src/lib/__tests__/deep-link.test.ts` covering all 8 target types (sessions, clubs, tournaments, chats, deen, store, profile, notifications), plus installed vs not-installed branch (where installed → in-app `navigate()`; non-installed → `window.location.href`).

### 8. Service worker click handler upgrade
- `public/firebase-messaging-sw.js` `notificationclick`: prefer focusing an existing client whose URL matches the same origin (in-app behaviour), otherwise open a new tab. Already partially present — make it robust for the listed deep-link routes.

### 9. Admin route restructure
- Convert `admin.notifications.tsx` into a layout (`<Outlet/>` + tab nav) with sub-routes:
  - `/admin/notifications` (index → redirect to campaigns)
  - `/admin/notifications/campaigns`
  - `/admin/notifications/monitoring`
  - `/admin/notifications/deep-link-tester`
  - `/admin/notifications/diagnostics`

## DB migration

```sql
-- deep_link_test_events (admin-only)
CREATE TABLE public.deep_link_test_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL,
  campaign_id uuid REFERENCES public.push_campaigns(id) ON DELETE SET NULL,
  target_type text NOT NULL,
  target_id text,
  resolved_route text,
  event text NOT NULL, -- sent|delivered|clicked|opened|route_resolved|route_failed
  platform text,
  user_agent text,
  installed boolean,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.deep_link_test_events TO authenticated;
GRANT ALL ON public.deep_link_test_events TO service_role;
ALTER TABLE public.deep_link_test_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read all" ON public.deep_link_test_events FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'));
CREATE POLICY "admins insert" ON public.deep_link_test_events FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin') AND admin_id = auth.uid());

-- push_campaigns: add fields needed by Campaign Center
ALTER TABLE public.push_campaigns
  ADD COLUMN IF NOT EXISTS deep_link_target jsonb,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
```

## Files to create

- `src/routes/settings.notification-preferences.tsx`
- `src/routes/admin.notifications.tsx` → converted to layout
- `src/routes/admin.notifications.index.tsx` → redirect
- `src/routes/admin.notifications.campaigns.tsx`
- `src/routes/admin.notifications.monitoring.tsx`
- `src/routes/admin.notifications.deep-link-tester.tsx`
- `src/routes/admin.notifications.diagnostics.tsx`
- `src/routes/api.public.hooks.dispatch-scheduled-campaigns.ts`
- `src/lib/deep-link.ts`
- `src/lib/deep-link.test.ts`
- `src/lib/campaigns.functions.ts` (audience resolve, count, dispatch-now, cancel)
- `src/lib/fcm-config.functions.ts` (getFcmConfigStatus)
- `src/lib/deep-link-test.functions.ts` (send-to-self, log event)
- supabase migration file

## Files to edit

- `public/firebase-messaging-sw.js` — robust notificationclick + emit `route_resolved`/`route_failed` events to track endpoint
- `src/routes/api.public.push-dispatch.ts` — accept new audience types (country/city/club/tournament/custom_segment)
- `src/routes/api.public.push-track.ts` — accept `route_resolved`/`route_failed`/`installed` events and write to `deep_link_test_events` when campaign is a test
- `src/routes/settings.notifications.tsx` — link to new preferences screen
- Admin sidebar — link the 4 new sub-routes

## Verification

After build:
1. `bunx vitest run src/lib/deep-link.test.ts`
2. Create a test campaign with `scheduled_at = now() + 60s`, wait, then `supabase--read_query` to confirm `push_campaigns.status='sent'` and `notification_history` rows present.
3. Smoke-load each new admin route via `browser--navigate_to_sandbox`.

## Out of scope (will call out to user)

- Physical-device PWA / APK / iOS Home Screen install testing — I can ship the in-app diagnostics and test-send tool so you can run it yourself on each device; I cannot drive a real device from here.
- Firebase Admin SDK server-side push: existing `fcm.server.ts` already implements HTTP v1 with the service account, so nothing to add there.

## Approx size

~12 new files, ~6 edits, 1 migration, 1 cron job, ~2.5k LOC. Will land in one batch.