-- Spec 017 FR-017-70 — editable session URLs with permanent old-link aliases.
--
-- Owner request 2026-10-07: a host must be able to rename a session's URL
-- (e.g. ...-9-00pm-to-10-00pm -> ...-9-00pm-to-11-00pm) at any time, and every
-- link already shared in WhatsApp / chats / bookmarks must keep opening the
-- same session. No cancel-and-recreate; joined players stay.
--
-- Design:
--   * public.session_slug_aliases(slug PK, session_id) keeps every retired slug.
--   * AFTER UPDATE OF slug trigger archives OLD.slug automatically, so EVERY
--     write path (app, MCP, admin, SQL) is covered — nobody can forget it.
--   * BEFORE INSERT/UPDATE guard: a new slug may not collide with another
--     session's alias (that would hijack someone else's shared link). Reusing
--     your OWN old alias is allowed (the alias row is dropped, slug goes live).
--   * Reads go through the server (service role); RLS on, no client access.
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.session_slug_aliases (
  slug        text PRIMARY KEY,
  session_id  uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  retired_at  timestamptz NOT NULL DEFAULT now(),
  retired_by  uuid NULL,
  CONSTRAINT session_slug_aliases_lower_chk CHECK (slug = lower(slug))
);
CREATE INDEX IF NOT EXISTS session_slug_aliases_session_idx ON public.session_slug_aliases(session_id);
ALTER TABLE public.session_slug_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_slug_aliases FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.session_slug_aliases TO service_role;

CREATE OR REPLACE FUNCTION public.tg_session_slug_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE owner_id uuid;
BEGIN
  IF NEW.slug IS NULL OR (TG_OP = 'UPDATE' AND NEW.slug IS NOT DISTINCT FROM OLD.slug) THEN
    RETURN NEW;
  END IF;
  NEW.slug := lower(NEW.slug);
  SELECT a.session_id INTO owner_id FROM public.session_slug_aliases a WHERE a.slug = NEW.slug;
  IF owner_id IS NOT NULL AND owner_id <> NEW.id THEN
    RAISE EXCEPTION 'SLUG_TAKEN' USING ERRCODE = '23505',
      DETAIL = 'This URL was used by another session and stays reserved so its shared links keep working.';
  END IF;
  IF owner_id = NEW.id THEN
    -- Going back to one of this session's own previous URLs.
    DELETE FROM public.session_slug_aliases WHERE slug = NEW.slug;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.tg_session_slug_archive()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.slug IS NOT NULL AND btrim(OLD.slug) <> '' AND NEW.slug IS DISTINCT FROM OLD.slug THEN
    INSERT INTO public.session_slug_aliases(slug, session_id, retired_by)
    VALUES (lower(OLD.slug), NEW.id, auth.uid())
    ON CONFLICT (slug) DO UPDATE SET session_id = EXCLUDED.session_id, retired_at = now(), retired_by = EXCLUDED.retired_by;
  END IF;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.tg_session_slug_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tg_session_slug_archive() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sessions_slug_guard ON public.sessions;
CREATE TRIGGER sessions_slug_guard
  BEFORE INSERT OR UPDATE OF slug ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.tg_session_slug_guard();

DROP TRIGGER IF EXISTS sessions_slug_archive ON public.sessions;
CREATE TRIGGER sessions_slug_archive
  AFTER UPDATE OF slug ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.tg_session_slug_archive();

COMMIT;
