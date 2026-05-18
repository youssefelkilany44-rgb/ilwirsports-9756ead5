-- 1) enum
DO $$ BEGIN
  CREATE TYPE public.album_visibility AS ENUM ('private','session_only','club_only','public');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2) column
ALTER TABLE public.gallery_albums
  ADD COLUMN IF NOT EXISTS visibility public.album_visibility NOT NULL DEFAULT 'public';

-- 3) backfill from is_public (and infer link-scoped when appropriate)
UPDATE public.gallery_albums
  SET visibility = CASE
    WHEN is_public THEN 'public'::public.album_visibility
    WHEN session_id IS NOT NULL THEN 'session_only'::public.album_visibility
    WHEN club_id IS NOT NULL THEN 'club_only'::public.album_visibility
    ELSE 'private'::public.album_visibility
  END
WHERE visibility = 'public' AND is_public = false;

-- 4) integrity: scoped visibilities require the matching link
ALTER TABLE public.gallery_albums
  DROP CONSTRAINT IF EXISTS gallery_albums_visibility_link_chk;
ALTER TABLE public.gallery_albums
  ADD CONSTRAINT gallery_albums_visibility_link_chk CHECK (
    (visibility <> 'session_only' OR session_id IS NOT NULL) AND
    (visibility <> 'club_only'    OR club_id    IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS gallery_albums_visibility_idx
  ON public.gallery_albums (visibility);

-- 5) replace SELECT policy with visibility-aware rules
DROP POLICY IF EXISTS "albums read" ON public.gallery_albums;
CREATE POLICY "albums read" ON public.gallery_albums
FOR SELECT USING (
  created_by = auth.uid()
  OR has_role(auth.uid(), 'admin'::app_role)
  OR (visibility = 'public')
  OR (visibility = 'club_only'    AND club_id    IS NOT NULL AND is_club_member(club_id, auth.uid()))
  OR (visibility = 'session_only' AND session_id IS NOT NULL AND (
        is_session_host(session_id, auth.uid())
        OR is_session_participant(session_id, auth.uid())
      ))
);
