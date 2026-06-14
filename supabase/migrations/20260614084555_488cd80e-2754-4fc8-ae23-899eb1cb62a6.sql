
-- Fix 2: gallery-media is now a PRIVATE bucket.
-- Replace the broad public-read storage policy with a visibility-aware one
-- that mirrors public.gallery_albums SELECT rules.

DROP POLICY IF EXISTS "gallery-media public read" ON storage.objects;
DROP POLICY IF EXISTS "gallery-media authed read" ON storage.objects;

CREATE POLICY "gallery-media visibility read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'gallery-media'
  AND (
    -- Owner of the path (first folder segment is uid) can always read
    auth.uid()::text = (storage.foldername(name))[1]
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1
      FROM public.gallery_items gi
      JOIN public.gallery_albums a ON a.id = gi.album_id
      WHERE gi.storage_path = storage.objects.name
        AND (
          a.created_by = auth.uid()
          OR a.visibility = 'public'
          OR (a.visibility = 'club_only'    AND a.club_id    IS NOT NULL AND public.is_club_member(a.club_id, auth.uid()))
          OR (a.visibility = 'session_only' AND a.session_id IS NOT NULL AND (
                public.is_session_host(a.session_id, auth.uid())
                OR public.is_session_participant(a.session_id, auth.uid())
              ))
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.gallery_albums a
      WHERE a.cover_url LIKE '%/' || storage.objects.name
        AND (
          a.created_by = auth.uid()
          OR a.visibility = 'public'
          OR (a.visibility = 'club_only'    AND a.club_id    IS NOT NULL AND public.is_club_member(a.club_id, auth.uid()))
          OR (a.visibility = 'session_only' AND a.session_id IS NOT NULL AND (
                public.is_session_host(a.session_id, auth.uid())
                OR public.is_session_participant(a.session_id, auth.uid())
              ))
        )
    )
  )
);
