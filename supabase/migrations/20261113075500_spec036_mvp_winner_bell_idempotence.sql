-- Spec036 A97: exactly one durable bell celebration per official session MVP.
-- The cron may replay after a process crash or push outage; the UNIQUE index
-- preserves user experience across concurrent retries without touching votes.
-- Existing notification RLS/service-only authority is unchanged.
CREATE UNIQUE INDEX IF NOT EXISTS notifications_mvp_winner_unique
  ON public.notifications (user_id, type, link)
  WHERE type = 'session_mvp_awarded' AND link IS NOT NULL;

COMMENT ON INDEX public.notifications_mvp_winner_unique IS
  'One in-app celebration for each official MVP winner and session; cron retries are idempotent.';
