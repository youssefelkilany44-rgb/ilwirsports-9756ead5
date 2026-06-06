DROP POLICY IF EXISTS "owner_write_dm_media" ON storage.objects;
DROP POLICY IF EXISTS "owner_read_dm_media" ON storage.objects;
DROP POLICY IF EXISTS "owner_update_dm_media" ON storage.objects;
DROP POLICY IF EXISTS "owner_delete_dm_media" ON storage.objects;
DROP POLICY IF EXISTS "DM senders can delete their own media" ON storage.objects;

CREATE POLICY "dm_media insert as sender in own thread"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'dm-media'
  AND (auth.uid())::text = (storage.foldername(name))[2]
  AND EXISTS (
    SELECT 1 FROM public.dm_threads t
    WHERE t.id::text = (storage.foldername(name))[1]
      AND (t.user_a = auth.uid() OR t.user_b = auth.uid())
  )
);

CREATE POLICY "dm_media read as thread participant"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'dm-media'
  AND EXISTS (
    SELECT 1 FROM public.dm_threads t
    WHERE t.id::text = (storage.foldername(name))[1]
      AND (t.user_a = auth.uid() OR t.user_b = auth.uid())
  )
);

CREATE POLICY "dm_media update own as sender"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'dm-media'
  AND (auth.uid())::text = (storage.foldername(name))[2]
)
WITH CHECK (
  bucket_id = 'dm-media'
  AND (auth.uid())::text = (storage.foldername(name))[2]
);

CREATE POLICY "dm_media delete own as sender"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'dm-media'
  AND (auth.uid())::text = (storage.foldername(name))[2]
);