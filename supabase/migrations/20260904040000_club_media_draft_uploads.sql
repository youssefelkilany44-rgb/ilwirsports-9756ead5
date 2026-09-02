-- Migration: 20260904040000_club_media_draft_uploads.sql
-- Description: Let a founder upload a crest/banner while CREATING a club, before
--   any club row (and therefore any club admin relationship) exists.
-- Spec: specs/004-ilwir-experience-expansion/tasks.md (D09)
--
-- PURPOSE
--   The club-media bucket already has "club-media admin upload", which requires
--   public.is_club_admin(((storage.foldername(name))[1])::uuid, auth.uid()).
--   During the creation wizard the club does not exist yet, so no policy grants
--   the write and the upload fails. This adds a narrow second path: an
--   authenticated user may write ONLY beneath a folder named with their own user
--   id. Nobody can write into anyone else's prefix, and reads are unchanged
--   (the bucket is already public-read).
--
--   Note the first-folder uuid cast in the existing policy: a non-uuid first
--   folder raises 22P02 and fails the whole insert, so the client path must keep
--   the user id as the FIRST segment — `<uid>/club-drafts/<slug>/<file>`.
--
-- ROLLBACK:
--   DROP POLICY IF EXISTS "club-media own draft upload" ON storage.objects;
--   DROP POLICY IF EXISTS "club-media own draft update" ON storage.objects;
--   DROP POLICY IF EXISTS "club-media own draft delete" ON storage.objects;
-- VERIFY:
--   SELECT policyname, cmd FROM pg_policies
--    WHERE tablename = 'objects' AND policyname LIKE 'club-media own draft%';

DROP POLICY IF EXISTS "club-media own draft upload" ON storage.objects;
CREATE POLICY "club-media own draft upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'club-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "club-media own draft update" ON storage.objects;
CREATE POLICY "club-media own draft update" ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'club-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'club-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "club-media own draft delete" ON storage.objects;
CREATE POLICY "club-media own draft delete" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'club-media'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Server-side bucket constraints (5MB file size limit, safe web image MIME types)
UPDATE storage.buckets
   SET file_size_limit = 5242880,
       allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
 WHERE id = 'club-media';

