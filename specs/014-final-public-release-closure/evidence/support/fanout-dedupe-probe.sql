-- T-014-045 retry-dedupe — tested at the level the property actually lives.
--
-- A trigger function cannot be invoked directly ("trigger functions can only be
-- called as triggers"), and the message PK prevents re-inserting the same id.
-- So the retry scenario is modelled where it genuinely occurs: the same
-- enqueue call made twice with the SAME stable dedupe key, which is exactly
-- what the repaired trigger produces for one message.
--
-- This runs on a FRESH database so counts are unambiguous.

\set ON_ERROR_STOP on
BEGIN;

INSERT INTO public.support_threads(id, user_id)
VALUES ('99999999-9999-9999-9999-999999999999',
        '88888888-8888-8888-8888-888888888888');
COMMIT;

\echo '### DEDUPE-1: first dispatch with key support_msg:<id>'
BEGIN;
SELECT public.enqueue_notification(
  '88888888-8888-8888-8888-888888888888'::uuid,
  'support'::public.notification_category,
  'support_message',
  'New support message',
  'New support message from a customer',
  '/admin/support/99999999-9999-9999-9999-999999999999',
  'support_msg:ffffffff-0000-0000-0000-000000000001',
  7::smallint,
  NULL,
  jsonb_build_object('thread_id','99999999-9999-9999-9999-999999999999'::uuid,'sensitive',false)
) AS first_call;
COMMIT;

\echo '### DEDUPE-2: REPLAY the identical dispatch (same key)'
BEGIN;
SELECT public.enqueue_notification(
  '88888888-8888-8888-8888-888888888888'::uuid,
  'support'::public.notification_category,
  'support_message',
  'New support message',
  'New support message from a customer',
  '/admin/support/99999999-9999-9999-9999-999999999999',
  'support_msg:ffffffff-0000-0000-0000-000000000001',
  7::smallint,
  NULL,
  jsonb_build_object('thread_id','99999999-9999-9999-9999-999999999999'::uuid,'sensitive',false)
) AS replay_call;
COMMIT;

\echo '### DEDUPE-3: delivered exactly ONCE despite two dispatches?'
SELECT
  (SELECT count(*) FROM public.notifications
    WHERE type = 'support_message') AS notification_rows,
  (SELECT count(*) FROM public.notification_deliveries
    WHERE category = 'support') AS delivery_rows;

\echo '### DEDUPE-4: NEGATIVE CONTROL — a DIFFERENT key DOES deliver (not a dead switch)'
BEGIN;
SELECT public.enqueue_notification(
  '88888888-8888-8888-8888-888888888888'::uuid,
  'support'::public.notification_category,
  'support_message',
  'New support message',
  'New support message from a customer',
  '/admin/support/99999999-9999-9999-9999-999999999999',
  'support_msg:ffffffff-0000-0000-0000-000000000002',
  7::smallint,
  NULL,
  '{}'::jsonb
) AS second_distinct_message;
COMMIT;

SELECT
  (SELECT count(*) FROM public.notifications WHERE type='support_message') AS notification_rows,
  (SELECT count(*) FROM public.notification_deliveries WHERE category='support') AS delivery_rows;
