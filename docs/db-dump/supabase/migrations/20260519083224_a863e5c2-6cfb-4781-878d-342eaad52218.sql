
ALTER TABLE public.gallery_albums
  ADD COLUMN IF NOT EXISTS archived_at   timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_at     timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at    timestamptz,
  ADD COLUMN IF NOT EXISTS purge_after   timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at    timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS gallery_albums_lifecycle_idx
  ON public.gallery_albums (created_by, deleted_at, archived_at, hidden_at);

DROP TRIGGER IF EXISTS trg_gallery_albums_updated_at ON public.gallery_albums;
CREATE TRIGGER trg_gallery_albums_updated_at
BEFORE UPDATE ON public.gallery_albums
FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

DROP POLICY IF EXISTS "albums read" ON public.gallery_albums;
CREATE POLICY "albums read"
ON public.gallery_albums
FOR SELECT
USING (
  created_by = auth.uid()
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR (
    deleted_at IS NULL
    AND archived_at IS NULL
    AND hidden_at IS NULL
    AND (
      visibility = 'public'::album_visibility
      OR (visibility = 'club_only'::album_visibility AND club_id IS NOT NULL AND public.is_club_member(club_id, auth.uid()))
      OR (visibility = 'session_only'::album_visibility AND session_id IS NOT NULL
          AND (public.is_session_host(session_id, auth.uid()) OR public.is_session_participant(session_id, auth.uid())))
      OR (visibility = 'link_access'::album_visibility)
    )
  )
);

DROP POLICY IF EXISTS "albums update creator" ON public.gallery_albums;
CREATE POLICY "albums update creator"
ON public.gallery_albums
FOR UPDATE
TO authenticated
USING (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (created_by = auth.uid() OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.soft_delete_album(_album_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _uid uuid := auth.uid(); _owner uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT created_by INTO _owner FROM public.gallery_albums WHERE id = _album_id;
  IF _owner IS NULL THEN RAISE EXCEPTION 'Album not found'; END IF;
  IF _owner <> _uid AND NOT public.has_role(_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  UPDATE public.gallery_albums
    SET deleted_at = now(), purge_after = now() + interval '30 days'
    WHERE id = _album_id;
END $$;

CREATE OR REPLACE FUNCTION public.restore_album(_album_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _uid uuid := auth.uid(); _owner uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT created_by INTO _owner FROM public.gallery_albums WHERE id = _album_id;
  IF _owner IS NULL THEN RAISE EXCEPTION 'Album not found'; END IF;
  IF _owner <> _uid AND NOT public.has_role(_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  UPDATE public.gallery_albums
    SET deleted_at = NULL, purge_after = NULL
    WHERE id = _album_id;
END $$;

CREATE OR REPLACE FUNCTION public.purge_expired_albums()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE _n int;
BEGIN
  WITH d AS (
    DELETE FROM public.gallery_albums
    WHERE deleted_at IS NOT NULL AND purge_after IS NOT NULL AND purge_after < now()
    RETURNING id
  )
  SELECT count(*) INTO _n FROM d;
  RETURN _n;
END $$;

REVOKE EXECUTE ON FUNCTION public.soft_delete_album(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.restore_album(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.purge_expired_albums() FROM anon, authenticated;
