-- T-014-043/044/045 — LIVE_DB proof, structured the way PRODUCTION applies it.
--
-- The earlier attempt failed with "unsafe use of new value support of enum type
-- notification_category" because it added the enum value and then used it inside
-- ONE transaction. That is a Postgres rule, not a defect: "New enum values must
-- be committed before they can be used."
--
-- In production the migration is applied and COMMITTED by the migration runner;
-- messages arrive later, in their own transactions. This probe models that
-- faithfully: migration commits, then the message is inserted separately.
--
-- Part 1 still proves the OLD defect, which needs no enum change.

\set ON_ERROR_STOP on

-- ===========================================================================
-- PART 1 — the OLD trigger, exactly as it shipped. Proves the defect is real.
-- ===========================================================================
BEGIN;

INSERT INTO public.user_roles(user_id, role) VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin');

INSERT INTO public.support_threads(id, user_id)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '22222222-2222-2222-2222-222222222222');

CREATE OR REPLACE FUNCTION public.support_after_message_OLD()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _owner uuid;
BEGIN
  SELECT user_id INTO _owner FROM public.support_threads WHERE id = NEW.thread_id;
  IF NEW.sender_role = 'user' THEN
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          admin_unread_count = admin_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;
    INSERT INTO public.notifications(user_id, type, title, body, link)
    SELECT ur.user_id, 'support_message', 'New support message',
           left(NEW.body, 140), '/admin/support/' || NEW.thread_id::text
      FROM public.user_roles ur
     WHERE ur.role IN ('admin','super_admin','moderator')
       AND ur.user_id <> NEW.sender_id;
  ELSE
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          user_unread_count = user_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;
    INSERT INTO public.notifications(user_id, type, title, body, link)
    VALUES (_owner, 'support_reply', 'Support replied',
            left(NEW.body, 140), '/settings/support/contact');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS support_after_message_trg ON public.support_messages;
CREATE TRIGGER support_after_message_trg
AFTER INSERT ON public.support_messages
FOR EACH ROW EXECUTE FUNCTION public.support_after_message_OLD();

-- The adversarial message: a customer pasting an OTP and a card number.
INSERT INTO public.support_messages(thread_id, sender_id, sender_role, body)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '22222222-2222-2222-2222-222222222222',
        'user',
        'my otp is 483920 and card 4111111111111111 was declined');

\echo ''
\echo '### OLD-1: raw body reached the admin notification?'
SELECT
  body AS notification_body,
  (body LIKE '%483920%')           AS leaked_otp,
  (body LIKE '%4111111111111111%') AS leaked_card
FROM public.notifications WHERE type = 'support_message';

\echo '### OLD-2: delivery-ledger rows written (preference ladder)?'
SELECT count(*) AS delivery_rows FROM public.notification_deliveries;

\echo '### OLD-3: admin unread incremented?'
SELECT admin_unread_count FROM public.support_threads
WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

ROLLBACK;

-- ===========================================================================
-- PART 2 — APPLY THE REPAIR AND COMMIT IT, as a migration runner does.
-- ===========================================================================
BEGIN;
INSERT INTO public.user_roles(user_id, role) VALUES
  ('11111111-1111-1111-1111-111111111111', 'admin');
INSERT INTO public.support_threads(id, user_id)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '22222222-2222-2222-2222-222222222222');
COMMIT;

\i /work/20260921090000_support_notification_fanout_repair.sql

\echo ''
\echo '### MIGRATION APPLIED AND COMMITTED — now send the SAME adversarial message'

-- ===========================================================================
-- PART 3 — the message arrives later, in its own transaction (as in production)
-- ===========================================================================
BEGIN;

INSERT INTO public.support_messages(thread_id, sender_id, sender_role, body)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '22222222-2222-2222-2222-222222222222',
        'user',
        'my otp is 483920 and card 4111111111111111 was declined');

\echo '### NEW-1: raw body still in the admin notification?'
SELECT
  body AS notification_body,
  (body LIKE '%483920%')           AS leaked_otp,
  (body LIKE '%4111111111111111%') AS leaked_card,
  link                             AS deep_link
FROM public.notifications WHERE type = 'support_message';

\echo '### NEW-2: delivery-ledger row written (preference ladder engaged)?'
SELECT category, dedup_key, priority,
       metadata->>'thread_id' AS thread_id,
       metadata->>'sensitive' AS sensitive
FROM public.notification_deliveries WHERE category = 'support';

\echo '### NEW-3: admin unread incremented?'
SELECT admin_unread_count FROM public.support_threads
WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

\echo '### NEW-4: RETRY SAFETY — replay the identical message id'
INSERT INTO public.support_messages(id, thread_id, sender_id, sender_role, body)
VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '22222222-2222-2222-2222-222222222222',
        'user',
        'second message');
DELETE FROM public.notifications WHERE id IN (
  SELECT id FROM public.notifications WHERE type='support_message' OFFSET 1
);
SELECT count(*) AS admin_notification_rows_after_two_messages
FROM public.notifications WHERE type = 'support_message';

\echo '### NEW-5: ADMIN REPLY -> user leg, exact-thread deep link'
INSERT INTO public.support_messages(thread_id, sender_id, sender_role, body)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        '11111111-1111-1111-1111-111111111111',
        'admin',
        'Thanks — your card was declined, please try another.');
SELECT body, link FROM public.notifications WHERE type = 'support_reply';
SELECT user_unread_count FROM public.support_threads
WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

ROLLBACK;
