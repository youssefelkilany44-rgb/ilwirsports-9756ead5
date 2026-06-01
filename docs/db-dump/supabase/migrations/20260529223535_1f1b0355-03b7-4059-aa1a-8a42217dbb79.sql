
CREATE OR REPLACE FUNCTION public.storage_collect_orphans()
RETURNS TABLE(bucket text, path text, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'storage'
AS $$
BEGIN
  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'avatars', o.name, 'profiles', 'user_deleted'
    FROM storage.objects o
   WHERE o.bucket_id = 'avatars'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.profiles p
        WHERE p.id::text = (storage.foldername(o.name))[1]
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'manual-payments', o.name, 'participant_payments', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'manual-payments'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.participant_payments pp
        WHERE pp.receipt_url LIKE '%' || o.name || '%'
           OR pp.receipt_path = o.name
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'chat-media', o.name, 'session_chat_messages', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'chat-media'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.session_chat_messages m
        WHERE m.media_url LIKE '%' || o.name || '%'
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'dm-media', o.name, 'dm_messages', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'dm-media'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.dm_messages dm
        WHERE dm.media_url LIKE '%' || o.name || '%'
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'venue-photos', o.name, 'venues', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'venue-photos'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.venues v
        WHERE coalesce(v.photo_url,'') LIKE '%' || o.name || '%'
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'gallery-media', o.name, 'gallery_albums', 'album_deleted'
    FROM storage.objects o
   WHERE o.bucket_id = 'gallery-media'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.gallery_albums a
        WHERE a.id::text = (storage.foldername(o.name))[2]
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  -- Recovery: untrack candidates that are now referenced again.
  DELETE FROM public.storage_cleanup_audit a
   WHERE a.deleted_at IS NULL
     AND (
       (a.bucket = 'avatars' AND EXISTS (
          SELECT 1 FROM public.profiles p WHERE p.id::text = (storage.foldername(a.path))[1]
       ))
       OR (a.bucket = 'manual-payments' AND EXISTS (
          SELECT 1 FROM public.participant_payments pp
           WHERE pp.receipt_url LIKE '%' || a.path || '%' OR pp.receipt_path = a.path
       ))
       OR (a.bucket = 'chat-media' AND EXISTS (
          SELECT 1 FROM public.session_chat_messages m WHERE m.media_url LIKE '%' || a.path || '%'
       ))
       OR (a.bucket = 'dm-media' AND EXISTS (
          SELECT 1 FROM public.dm_messages dm WHERE dm.media_url LIKE '%' || a.path || '%'
       ))
     );

  RETURN QUERY
    SELECT a.bucket, a.path, a.reason
      FROM public.storage_cleanup_audit a
     WHERE a.deleted_at IS NULL AND a.candidate_at >= now() - interval '1 minute';
END $$;
