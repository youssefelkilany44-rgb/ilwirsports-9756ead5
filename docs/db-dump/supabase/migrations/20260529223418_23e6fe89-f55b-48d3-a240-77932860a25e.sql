
CREATE TABLE IF NOT EXISTS public.storage_cleanup_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket text NOT NULL,
  path text NOT NULL,
  source_table text,
  reason text NOT NULL,
  candidate_at timestamptz NOT NULL DEFAULT now(),
  purge_after timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  deleted_at timestamptz,
  delete_error text,
  UNIQUE (bucket, path)
);

GRANT SELECT ON public.storage_cleanup_audit TO authenticated;
GRANT ALL ON public.storage_cleanup_audit TO service_role;

ALTER TABLE public.storage_cleanup_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view cleanup audit"
  ON public.storage_cleanup_audit
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'));

CREATE INDEX IF NOT EXISTS storage_cleanup_audit_purge_idx
  ON public.storage_cleanup_audit (purge_after)
  WHERE deleted_at IS NULL;

-- Scan storage.objects for orphans and insert new candidate rows.
-- "Orphan" = the file's parent record is gone OR the file is no longer
-- referenced anywhere we care about. Always conservative: when in doubt,
-- skip. Only inserts NEW candidates — never re-inserts an existing path.
CREATE OR REPLACE FUNCTION public.storage_collect_orphans()
RETURNS TABLE(bucket text, path text, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'storage'
AS $$
DECLARE
  _new_count int := 0;
BEGIN
  -- avatars/<user_id>/<file>:
  -- protected user-data → only orphan if the user no longer exists AND the
  -- file is older than 24 h (avoids racing fresh sign-ups).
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

  -- manual-payments/<session>/<user>/<file>: orphan if no participant_payment
  -- references this exact path AND the file is > 24 h old.
  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'manual-payments', o.name, 'participant_payments', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'manual-payments'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.participant_payments pp
        WHERE pp.proof_url LIKE '%' || o.name || '%'
           OR pp.proof_path = o.name
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  -- chat-media/<session>/<user>/<file>: orphan if no session_chat_messages
  -- row references this path AND > 24 h old.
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

  -- dm-media/<thread>/<user>/<file>: orphan if no dm_messages reference + > 24 h.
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

  -- venue-photos: orphan if no venues row references this path + > 24 h.
  INSERT INTO public.storage_cleanup_audit (bucket, path, source_table, reason)
  SELECT 'venue-photos', o.name, 'venues', 'not_referenced'
    FROM storage.objects o
   WHERE o.bucket_id = 'venue-photos'
     AND o.created_at < now() - interval '24 hours'
     AND NOT EXISTS (
       SELECT 1 FROM public.venues v
        WHERE coalesce(v.photo_url,'') LIKE '%' || o.name || '%'
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.venue_photos vp
        WHERE coalesce(vp.url,'') LIKE '%' || o.name || '%'
           OR coalesce(vp.path,'') = o.name
     )
  ON CONFLICT (bucket, path) DO NOTHING;

  -- gallery-media/<club>/<album>/<file>: orphan if its album is gone (hard
  -- deletes only — soft-deleted albums are still protected until purge runs).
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

  -- A file that's been re-referenced since being flagged should be untracked
  -- (recovery path). Remove any candidate row whose path now matches a live
  -- reference. Keep deleted rows (deleted_at IS NOT NULL) as history.
  DELETE FROM public.storage_cleanup_audit a
   WHERE a.deleted_at IS NULL
     AND (
       (a.bucket = 'avatars' AND EXISTS (
          SELECT 1 FROM public.profiles p WHERE p.id::text = (storage.foldername(a.path))[1]
       ))
       OR (a.bucket = 'manual-payments' AND EXISTS (
          SELECT 1 FROM public.participant_payments pp
           WHERE pp.proof_url LIKE '%' || a.path || '%' OR pp.proof_path = a.path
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

REVOKE ALL ON FUNCTION public.storage_collect_orphans() FROM public;
GRANT EXECUTE ON FUNCTION public.storage_collect_orphans() TO service_role;

-- Return up to N candidates whose grace period has elapsed.
CREATE OR REPLACE FUNCTION public.storage_due_for_purge(_limit int DEFAULT 500)
RETURNS TABLE(id uuid, bucket text, path text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT a.id, a.bucket, a.path
    FROM public.storage_cleanup_audit a
   WHERE a.deleted_at IS NULL
     AND a.purge_after <= now()
   ORDER BY a.purge_after ASC
   LIMIT GREATEST(1, LEAST(_limit, 2000))
$$;

REVOKE ALL ON FUNCTION public.storage_due_for_purge(int) FROM public;
GRANT EXECUTE ON FUNCTION public.storage_due_for_purge(int) TO service_role;

-- Mark a candidate row as deleted (or as failed-to-delete).
CREATE OR REPLACE FUNCTION public.storage_mark_purged(_id uuid, _error text DEFAULT NULL)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  UPDATE public.storage_cleanup_audit
     SET deleted_at = CASE WHEN _error IS NULL THEN now() ELSE deleted_at END,
         delete_error = _error
   WHERE id = _id
$$;

REVOKE ALL ON FUNCTION public.storage_mark_purged(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.storage_mark_purged(uuid, text) TO service_role;
