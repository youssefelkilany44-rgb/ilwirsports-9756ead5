-- SOURCE ONLY / NOT APPLIED. Existing ownership RLS and grants stay unchanged.
-- BEFORE UPDATE sees the row locked by UPDATE/ON CONFLICT, so delayed tab/offline
-- acknowledgements cannot replace a newer cursor. No existing rows are rewritten.
BEGIN;

CREATE OR REPLACE FUNCTION public.keep_chat_read_cursor_monotonic()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.last_read_at := greatest(OLD.last_read_at, NEW.last_read_at);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.keep_chat_read_cursor_monotonic() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS dm_reads_monotonic ON public.dm_reads;
CREATE TRIGGER dm_reads_monotonic BEFORE UPDATE ON public.dm_reads
  FOR EACH ROW EXECUTE FUNCTION public.keep_chat_read_cursor_monotonic();

DROP TRIGGER IF EXISTS session_chat_reads_monotonic ON public.session_chat_reads;
CREATE TRIGGER session_chat_reads_monotonic BEFORE UPDATE ON public.session_chat_reads
  FOR EACH ROW EXECUTE FUNCTION public.keep_chat_read_cursor_monotonic();

DROP TRIGGER IF EXISTS session_dm_reads_monotonic ON public.session_dm_reads;
CREATE TRIGGER session_dm_reads_monotonic BEFORE UPDATE ON public.session_dm_reads
  FOR EACH ROW EXECUTE FUNCTION public.keep_chat_read_cursor_monotonic();

COMMIT;
