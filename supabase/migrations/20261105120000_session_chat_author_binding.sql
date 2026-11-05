-- 029 T032 / FR-005, FR-006, FR-008: bind every chat message to its author.
--
-- The live INSERT policy was
--   (user_id = auth.uid() AND is_session_chat_open(...))
--   OR is_session_host(...) OR has_role(auth.uid(), 'admin')
-- so the host/admin branches could insert a row with ANY user_id: a host could
-- author a message as a player. The UPDATE policy checked only
-- `user_id = auth.uid()`, while authenticated still held column grants on
-- `session_id` and `kind`, so an author could relocate a message to another
-- session or turn it into a system card.
--
-- A policy cannot express "the author is the caller" for the host/admin
-- branches (WITH CHECK cannot see OLD, and any surviving permissive policy is
-- OR-ed around a restrictive one), so the invariant lives in a trigger:
--
--   INSERT  NEW.user_id must be the caller's auth.uid()
--   UPDATE  user_id, session_id and kind are immutable
--
-- Service-role and trusted SQL writes (auth.uid() IS NULL) keep working, which
-- is how session-manage posts its system summaries. Legitimate host, admin and
-- participant writes all pass `user_id = auth.uid()`: every server writer uses
-- the acting user's own id with kind = 'system'.

BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.guard_session_chat_author()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  -- No JWT: service role, a migration, or a trusted server task. RLS still
  -- decides whether an anon caller reaches this point (it does not).
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'CHAT_AUTHOR_MISMATCH' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: a message keeps its author, its conversation and its kind. Content
  -- and the soft-delete markers may still change (author delete, host delete).
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.kind IS DISTINCT FROM OLD.kind THEN
    RAISE EXCEPTION 'CHAT_MESSAGE_IMMUTABLE' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.guard_session_chat_author() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS session_chat_messages_author_guard ON public.session_chat_messages;
CREATE TRIGGER session_chat_messages_author_guard
  BEFORE INSERT OR UPDATE ON public.session_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_session_chat_author();

NOTIFY pgrst, 'reload schema';
COMMIT;
