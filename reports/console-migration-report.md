# Console → Reporter Migration Report

Generated: 2026-06-11T19:43:53.172Z

- **Total files**: 52
- **Total console.error**: 136
- **Total console.log**: 8

| File | console.error | console.log | Recommended replacement |
| --- | ---: | ---: | --- |
| `src/lib/venues.functions.ts` | 18 | 0 | `reportServerError()` |
| `src/routes/lovable/email/auth/webhook.ts` | 9 | 2 | `reportClientError()` |
| `src/lib/sessions.functions.ts` | 9 | 0 | `reportServerError()` |
| `src/routes/lovable/email/transactional/send.ts` | 7 | 2 | `reportClientError()` |
| `src/routes/lovable/email/suppression.ts` | 7 | 1 | `reportClientError()` |
| `src/routes/lovable/email/queue/process.ts` | 7 | 0 | `reportClientError()` |
| `src/lib/play-page.functions.ts` | 6 | 0 | `reportServerError()` |
| `src/lib/fcm.server.ts` | 5 | 0 | `reportServerError()` |
| `src/lib/location.functions.ts` | 5 | 0 | `reportServerError()` |
| `src/lib/home.functions.ts` | 4 | 0 | `reportServerError()` |
| `src/lib/payments-flow.functions.ts` | 4 | 0 | `reportServerError()` |
| `src/components/sessions/ShareSheet.tsx` | 3 | 0 | `reportClientError()` |
| `src/lib/sport-prefs.functions.ts` | 3 | 0 | `reportServerError()` |
| `src/routes/_tabs.deen.tsx` | 3 | 0 | `reportClientError()` |
| `src/routes/email/unsubscribe.ts` | 2 | 1 | `reportClientError()` |
| `src/lib/email/router.ts` | 2 | 0 | `reportClientError()` |
| `src/lib/email/send.server.ts` | 2 | 0 | `reportServerError()` |
| `src/lib/profile.functions.ts` | 2 | 0 | `reportServerError()` |
| `src/lib/turnstile.functions.ts` | 2 | 0 | `reportServerError()` |
| `src/routes/admin.email-health.tsx` | 2 | 0 | `reportClientError()` |
| `src/routes/api/public/hooks/lock-stale-chats.ts` | 2 | 0 | `reportServerError()` |
| `src/routes/api/public/hooks/session-reminders.ts` | 2 | 0 | `reportServerError()` |
| `src/routes/api/public/hooks/weather-check.ts` | 2 | 0 | `reportServerError()` |
| `src/routes/dm.$userId.tsx` | 2 | 0 | `reportClientError()` |
| `src/components/sessions/DropPinPanel.tsx` | 1 | 0 | `reportClientError()` |
| `src/components/sessions/PlayerShareSheet.tsx` | 1 | 0 | `reportClientError()` |
| `src/integrations/supabase/auth-middleware.ts` | 1 | 0 | `reportServerError()` |
| `src/integrations/supabase/client.server.ts` | 1 | 0 | `reportServerError()` |
| `src/integrations/supabase/client.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/ai-recommendations.functions.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/clubs.functions.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/deen.functions.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/notify.server.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/orders.functions.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/payments-alerts.functions.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/profile-cache.server.ts` | 0 | 1 | `reportServerError()` |
| `src/lib/query-logger.ts` | 1 | 0 | `reportClientError()` |
| `src/lib/redirect-trace.ts` | 0 | 1 | `reportClientError()` |
| `src/lib/region-context.tsx` | 1 | 0 | `reportClientError()` |
| `src/lib/server-fn-debug.ts` | 1 | 0 | `reportClientError()` |
| `src/lib/sponsors.functions.ts` | 1 | 0 | `reportServerError()` |
| `src/lib/use-is-admin.ts` | 1 | 0 | `reportClientError()` |
| `src/lib/xp-logger.server.ts` | 1 | 0 | `reportServerError()` |
| `src/routes/__root.tsx` | 1 | 0 | `reportClientError()` |
| `src/routes/_tabs.sessions.tsx` | 1 | 0 | `reportClientError()` |
| `src/routes/admin.branding.tsx` | 1 | 0 | `reportClientError()` |
| `src/routes/admin.tsx` | 1 | 0 | `reportClientError()` |
| `src/routes/api/public/hooks/venue-coverage-snapshot.ts` | 1 | 0 | `reportServerError()` |
| `src/routes/auth.callback.tsx` | 1 | 0 | `reportClientError()` |
| `src/routes/lovable/email/transactional/preview.ts` | 1 | 0 | `reportClientError()` |
| `src/routes/sitemap-clubs[.]xml.ts` | 1 | 0 | `reportClientError()` |
| `src/routes/sitemap-sessions[.]xml.ts` | 1 | 0 | `reportClientError()` |
