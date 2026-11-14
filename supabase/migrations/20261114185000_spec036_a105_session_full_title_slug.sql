-- Spec036 A105: widen SESSION-only URL grammar, preserve short legacy aliases.
-- Do not change 48-character club or product URL constraints.
BEGIN;
SET LOCAL lock_timeout = '8s';

ALTER TABLE public.sessions DROP CONSTRAINT IF EXISTS sessions_slug_format_chk;
ALTER TABLE public.sessions ADD CONSTRAINT sessions_slug_format_chk
CHECK (slug IS NULL OR slug ~ '^[a-z0-9]([a-z0-9-]{1,178})[a-z0-9]$');

-- Owner-annotated published football session: remove the accidental '-foo'
-- ending and include the complete normalized public title. The existing
-- archive trigger saves its previous 48-char URL as a permanent alias.
DO $$
DECLARE
  v_id uuid := 'ac41c1ef-5a9a-4524-9087-c55d52cefe61';
  v_title text;
  v_old text;
  v_new text;
  v_taken boolean;
BEGIN
  SELECT title, slug INTO v_title, v_old
  FROM public.sessions WHERE id=v_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A105 target session not found; no slug migration applied';
  END IF;
  v_new := left(btrim(regexp_replace(
    lower(v_title), '[^a-z0-9]+', '-', 'g'
  ), '-'), 180);
  v_new := rtrim(v_new, '-');
  IF length(v_new) < 3 THEN RAISE EXCEPTION 'A105 title cannot form safe slug'; END IF;
  SELECT EXISTS(
    SELECT 1 FROM public.sessions WHERE slug=v_new AND id<>v_id
  ) OR EXISTS(
    SELECT 1 FROM public.session_slug_aliases WHERE slug=v_new AND session_id<>v_id
  ) INTO v_taken;
  IF v_taken THEN RAISE EXCEPTION 'A105 full-title slug is already claimed'; END IF;
  IF v_old IS DISTINCT FROM v_new THEN
    UPDATE public.sessions SET slug=v_new, slug_updated_at=now()
    WHERE id=v_id;
  END IF;
END $$;

COMMIT;
