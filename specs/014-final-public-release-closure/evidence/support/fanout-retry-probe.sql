-- T-014-045 retry-dedupe, tested honestly.
--
-- The earlier attempt at this deleted a notification row by hand to make the
-- count come out right, which proves nothing. This one replays the trigger for
-- the SAME message id — the actual retry scenario — and counts real deliveries.

\set ON_ERROR_STOP on
BEGIN;

INSERT INTO public.user_roles(user_id, role) VALUES
  ('44444444-4444-4444-4444-444444444444', 'admin');
INSERT INTO public.support_threads(id, user_id)
VALUES ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        '55555555-5555-5555-5555-555555555555');
COMMIT;

-- Insert one message normally. The trigger fires once.
BEGIN;
INSERT INTO public.support_messages(id, thread_id, sender_id, sender_role, body)
VALUES ('ffffffff-ffff-ffff-ffff-ffffffffffff',
        'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        '55555555-5555-5555-5555-555555555555',
        'user',
        'hello, my order has not arrived');

\echo '### RETRY-1: after the first dispatch'
SELECT count(*) AS notifications FROM public.notifications WHERE type = 'support_message';
SELECT count(*) AS deliveries FROM public.notification_deliveries WHERE category = 'support';
COMMIT;

-- REPLAY: re-fire the trigger for the SAME row, as a retried dispatch would.
-- This is the real idempotency question — not a fresh message, the same one.
BEGIN;
SELECT public.support_after_message()
  FROM public.support_messages
 WHERE id = 'ffffffff-ffff-ffff-ffff-ffffffffffff' \gset

\echo '### RETRY-2: after replaying the SAME message id'
SELECT count(*) AS notifications FROM public.notifications WHERE type = 'support_message';
SELECT count(*) AS deliveries FROM public.notification_deliveries WHERE category = 'support';

\echo '### RETRY-3: the dedupe key is stable across the replay (must be identical)'
SELECT dedup_key FROM public.notification_deliveries WHERE category = 'support';

ROLLBACK;
