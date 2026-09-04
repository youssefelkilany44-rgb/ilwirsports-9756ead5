-- Chat ordering and audit timestamps are server-owned.
--
-- The existing DEFAULT now() only applies when created_at is omitted. An
-- authenticated client could still provide a future created_at, which would
-- make dm_touch_thread() and inbox ordering treat that message as newest.
-- This migration is a proposal for the owner to apply through the normal
-- staging/production migration workflow; it has not been run by A4.

CREATE OR REPLACE FUNCTION public.set_chat_message_created_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
  ELSIF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'created_at is server-owned';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chat_message_created_at() FROM PUBLIC;

DROP TRIGGER IF EXISTS dm_messages_server_created_at ON public.dm_messages;
CREATE TRIGGER dm_messages_server_created_at
BEFORE INSERT ON public.dm_messages
FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_created_at();

DROP TRIGGER IF EXISTS dm_messages_server_created_at_update ON public.dm_messages;
CREATE TRIGGER dm_messages_server_created_at_update
BEFORE UPDATE OF created_at ON public.dm_messages
FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_created_at();

DROP TRIGGER IF EXISTS session_dm_messages_server_created_at ON public.session_dm_messages;
CREATE TRIGGER session_dm_messages_server_created_at
BEFORE INSERT ON public.session_dm_messages
FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_created_at();

DROP TRIGGER IF EXISTS session_dm_messages_server_created_at_update ON public.session_dm_messages;
CREATE TRIGGER session_dm_messages_server_created_at_update
BEFORE UPDATE OF created_at ON public.session_dm_messages
FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_created_at();

DROP TRIGGER IF EXISTS session_chat_messages_server_created_at ON public.session_chat_messages;
CREATE TRIGGER session_chat_messages_server_created_at
BEFORE INSERT ON public.session_chat_messages
FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_created_at();

DROP TRIGGER IF EXISTS session_chat_messages_server_created_at_update ON public.session_chat_messages;
CREATE TRIGGER session_chat_messages_server_created_at_update
BEFORE UPDATE OF created_at ON public.session_chat_messages
FOR EACH ROW EXECUTE FUNCTION public.set_chat_message_created_at();
