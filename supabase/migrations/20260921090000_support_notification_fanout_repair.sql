-- Spec 014 T-014-043 / T-014-044 / T-014-045 — support notification fan-out repair.
--
-- WHY THIS EXISTS
-- The support trigger (20260519174227) fires three defects on every message:
--
--   1. RAW BODY IN THE PREVIEW. Both branches do `left(NEW.body, 140)` into
--      `notifications.body`. A customer pasting an OTP or a card number into a
--      support message has it written into a row that fans out to admin in-app
--      notifications and (via notify.server.ts) to FCM push and email. FD-6 and
--      T-014-045 forbid exactly this.
--
--   2. NO PREFERENCE LADDER. It INSERTs into `notifications` directly, bypassing
--      `enqueue_notification` entirely — so per-category prefs, Asia/Kuala_Lumpur
--      quiet hours, daily caps, cooldowns and the dedupe ledger never apply to
--      support. A user who muted notifications still gets support pushes.
--
--   3. USER DEEP LINK IS NOT THREAD-SPECIFIC. Admin gets
--      '/admin/support/<thread_id>' but the user gets the static
--      '/settings/support/contact'. T-014-043 requires the deep link to open the
--      EXACT thread.
--
-- FORWARD-ONLY. Creates/replaces only. Touches no existing row.
-- SECURITY DEFINER with pinned search_path, matching the existing convention.

-- ---------------------------------------------------------------------------
-- 1. A first-class `support` notification category.
--    Without it, support notifications have to masquerade as 'system', which
--    would make the per-category preference gate meaningless — a user could not
--    mute support without also muting system notices.
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ALTER TYPE public.notification_category ADD VALUE IF NOT EXISTS 'support';
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Redaction — ALLOW-LIST, not deny-list.
--    The preview never echoes body content. It reports only that a message
--    arrived and whether it looked sensitive, so a frightened customer's OTP
--    cannot reach a push, an email or an admin's lock screen.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_body_looks_sensitive(_body text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT _body IS NOT NULL AND (
       _body ~ '\m\d{6}\M'                                    -- OTP-shaped
    OR _body ~ '\m\d{13,19}\M'                               -- card-shaped PAN
    OR _body ~* '\m(cvv|cvc|otp|pin|password|passcode)\M\s*[:=]?'  -- labelled secrets
    OR _body ~ '\m\d{3}[-[:space:]]?\d{3}[-[:space:]]?\d{4}\M' -- phone-shaped
    OR _body ~ '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' -- email
  );
$$;

CREATE OR REPLACE FUNCTION public.support_notification_preview(_body text, _audience text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN _audience = 'admin' THEN
      CASE WHEN public.support_body_looks_sensitive(_body)
        THEN 'New support message (may contain sensitive details — open in app)'
        ELSE 'New support message from a customer'
      END
    ELSE
      CASE WHEN public.support_body_looks_sensitive(_body)
        THEN 'ILWIR Support replied (open in app)'
        ELSE 'ILWIR Support replied to your message'
      END
  END;
$$;

-- ---------------------------------------------------------------------------
-- 3. The repaired trigger.
--    Same signature and same unread-counter behaviour; the notification legs now
--    go through the single enqueue path with a stable per-message dedupe key.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.support_after_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner uuid;
  _is_sensitive boolean;
  _preview text;
BEGIN
  SELECT user_id INTO _owner FROM public.support_threads WHERE id = NEW.thread_id;
  _is_sensitive := public.support_body_looks_sensitive(NEW.body);

  IF NEW.sender_role = 'user' THEN
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          admin_unread_count = admin_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;

    -- One enqueue per (admin, message). The dedupe key is stable across a retry
    -- of the same message, so a replayed dispatch delivers once.
    _preview := public.support_notification_preview(NEW.body, 'admin');
    PERFORM public.enqueue_notification(
      ur.user_id,
      'support'::public.notification_category,
      'support_message',
      'New support message',
      _preview,
      '/admin/support/' || NEW.thread_id::text,          -- exact thread
      'support_msg:' || NEW.id::text,                     -- stable dedupe key
      7::smallint,                                        -- ops-urgent
      NULL,
      jsonb_build_object('thread_id', NEW.thread_id, 'sensitive', _is_sensitive)
    )
    FROM public.user_roles ur
    WHERE ur.role IN ('admin', 'super_admin', 'moderator')
      AND ur.user_id <> NEW.sender_id;
  ELSE
    UPDATE public.support_threads
      SET last_message_at = NEW.created_at,
          user_unread_count = user_unread_count + 1,
          updated_at = now()
      WHERE id = NEW.thread_id;

    IF _owner IS NOT NULL THEN
      _preview := public.support_notification_preview(NEW.body, 'user');
      PERFORM public.enqueue_notification(
        _owner,
        'support'::public.notification_category,
        'support_reply',
        'Support replied',
        _preview,
        '/settings/support/contact?thread=' || NEW.thread_id::text,  -- exact thread
        'support_reply:' || NEW.id::text,
        7::smallint,
        NULL,
        jsonb_build_object('thread_id', NEW.thread_id, 'sensitive', _is_sensitive)
      );
    END IF;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS support_after_message_trg ON public.support_messages;
CREATE TRIGGER support_after_message_trg
AFTER INSERT ON public.support_messages
FOR EACH ROW EXECUTE FUNCTION public.support_after_message();

-- ---------------------------------------------------------------------------
-- 4. Grants. The helper predicates are pure and safe to expose; the trigger
--    function itself is never called directly by clients.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.support_body_looks_sensitive(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.support_notification_preview(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.support_body_looks_sensitive(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.support_notification_preview(text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_after_message() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- POST-APPLY VERIFICATION (run after this migration; all must hold)
--
--   -- a. category exists
--   SELECT 'support' = ANY(enum_range(NULL::public.notification_category)::text[]);
--
--   -- b. redaction predicate behaves
--   SELECT public.support_body_looks_sensitive('my otp is 483920');      -- true
--   SELECT public.support_body_looks_sensitive('when will it ship?');    -- false
--
--   -- c. the preview never carries the body
--   SELECT public.support_notification_preview('otp 483920', 'admin');   -- no '483920'
--
--   -- d. the trigger no longer writes raw body into notifications
--   SELECT prosrc FROM pg_proc WHERE proname = 'support_after_message';
--     -- must NOT contain a body slice; previews come from
--     -- public.support_notification_preview only.
--
-- ROLLBACK: re-apply 20260519174227 to restore the previous trigger body. The
-- enum value 'support' is additive and cannot be removed; that is acceptable
-- because unused enum members are inert.
-- ---------------------------------------------------------------------------
