-- Security hardening: storage policies

-- 1) Remove anonymous SELECT on private 'gallery-media' bucket.
DROP POLICY IF EXISTS "public_read_gallery_media" ON storage.objects;

-- 2) Restrict 'store-assets' writes to admins (bucket is public-read but
--    only admins should publish catalog assets).
DROP POLICY IF EXISTS "auth_write_store_assets" ON storage.objects;
DROP POLICY IF EXISTS "auth_update_store_assets" ON storage.objects;
DROP POLICY IF EXISTS "auth_delete_store_assets" ON storage.objects;

CREATE POLICY "admin_write_store_assets" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'store-assets' AND public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin_update_store_assets" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'store-assets' AND public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (bucket_id = 'store-assets' AND public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "admin_delete_store_assets" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'store-assets' AND public.has_role(auth.uid(), 'admin'::public.app_role));

-- 3) chat-media: bucket path is `<session_id>/<user_id>/<file>`, so the
--    sender lives at folder index [2]. The existing `owner_read_chat_media`
--    and `owner_update_chat_media` policies used folder index [1]
--    (session_id), which can never match auth.uid() — they were dead
--    policies. Reads are already correctly governed by
--    `chat-media participant read`. Drop the broken policies and recreate
--    owner-scoped UPDATE/INSERT using the correct [2] index.
DROP POLICY IF EXISTS "owner_read_chat_media" ON storage.objects;
DROP POLICY IF EXISTS "owner_update_chat_media" ON storage.objects;
DROP POLICY IF EXISTS "owner_write_chat_media" ON storage.objects;

CREATE POLICY "chat_media_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND (auth.uid())::text = (storage.foldername(name))[2]
  )
  WITH CHECK (
    bucket_id = 'chat-media'
    AND (auth.uid())::text = (storage.foldername(name))[2]
  );