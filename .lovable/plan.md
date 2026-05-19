## Scope (5 features, last one is a duplicate)

1. **Test-mode endpoint** to simulate the 24h prep and 3h arrival cron windows for one session, end-to-end.
2. **Admin dashboard** for transactional email send failures (filter by session, template, recipient).
3. **Per-attempt dispatch record** with status (`queued | sent | skipped | failed`), reason, idempotency key, recipient, template, session.
4. **Per-recipient toggle** to suppress operational session emails (minimal-mode aware), separate from existing `notif_sessions` (which gates pushes/in-app).
5. **Link reminder notification → email**: store `dispatch_id` on `notification_deliveries.metadata` and surface a "View email" link in the notifications history.

## Database changes (one migration)

Replace the aggregate `session_email_dispatches` schema with a per-recipient row:

```text
session_email_dispatches
  id                uuid PK
  session_id        uuid -> sessions
  host_id           uuid                       (null for cron-sourced)
  template_name     text
  window_key        text                       ('24h' | '3h' | 'host' | 'test:24h' | 'test:3h')
  source            text                       ('host' | 'cron' | 'test')
  recipient_user_id uuid
  recipient_email   text                       (lowercased)
  status            text                       ('queued' | 'sent' | 'skipped' | 'failed')
  reason            text                       (skip/fail reason; null on sent)
  idempotency_key   text
  message_id        text                       (links to email_send_log.message_id)
  is_test           boolean default false
  created_at        timestamptz default now()
```

- Drop the old aggregate columns (`recipient_count`, `skipped_count`); keep the table name.
- Indexes: `(session_id, created_at desc)`, `(status, created_at desc)`, `(template_name, status)`, `(message_id)`.
- RLS: keep host-can-view-own; add admin-can-view-all via `has_role(auth.uid(), 'admin')`.
- Add `notif_session_emails boolean default true` to `profiles_private` — the new per-recipient operational-email switch.

## Server-side changes

- `src/lib/email/send.server.ts` — return `messageId` already; no change.
- `src/lib/email/session-email.functions.ts` (host send):
  - Honor `notif_session_emails` (non-critical only) alongside existing checks.
  - Insert one `session_email_dispatches` row **per recipient** with status/reason and the `messageId` returned by the dispatcher.
  - Cap check now counts distinct `(session_id, template_name, source='host')` rows in 24h.
- `src/routes/api/public/hooks/session-reminders.ts`:
  - Same per-recipient logging with `source='cron'`, `window_key=match.key`, `is_test=false`.
  - On enqueue, attach `dispatch_id` to the matching `enqueueNotification` call so the notification row links back to the email.
- **New cron-callable test endpoint** `src/routes/api/public/hooks/session-reminders-test.ts`:
  - POST `{ session_id, window: '24h'|'3h'|'both', dry_run?: boolean, target_email?: string }`.
  - Requires either admin JWT in `Authorization` (`has_role(uid,'admin')`) **or** the project `apikey` header (cron pattern).
  - Runs the reminder pipeline against the given session, forcing the chosen window, marking rows `is_test=true`, `source='test'`. If `target_email` is set, sends only to that address (admin's own).
- **New** `src/lib/admin/email-failures.functions.ts` — `listEmailFailures({ status?, session_id?, template?, recipient?, since?, limit })` joined with `email_send_log` for latest status, gated by `requireSupabaseAuth` + admin check.

## Frontend

- `src/routes/admin.email-health.tsx` — new admin page:
  - Filter bar (status, template, session id, recipient, time range).
  - KPI cards (queued / sent / skipped / failed last 24h).
  - Failures table: time, session, template, recipient (redacted), status, reason, message_id, idempotency_key, "Resend test" button (opens the test endpoint with that template/session).
  - "Run test cadence" panel: pick a session + window, fire the test endpoint to the admin's own email.
  - Add to `admin.tsx` nav under Overview as "Email Health".
- `src/routes/settings.notifications.tsx` — add a row toggle `notif_session_emails` ("Session emails from hosts") under the existing session row; auto-off when minimal mode is on (visually disabled, mirrors existing pattern).
- `src/routes/notifications.tsx` — when a row's `metadata.dispatch_id` exists, render a small "View email" affordance that opens an admin-only details popover for staff (regular users see no link); for non-staff, surface "Email sent" badge when `metadata.email_message_id` is present.

## Out of scope / non-goals

- No retry button (failures auto-retry via the existing email queue).
- No DLQ surfacing here (already in `email_send_log` with status `dlq`).
- No public email-template editor.
