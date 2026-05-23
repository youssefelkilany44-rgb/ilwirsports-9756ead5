
-- 1. follows: restrict social graph reads to signed-in users
DROP POLICY IF EXISTS follows_select_all ON public.follows;
CREATE POLICY follows_select_authenticated
  ON public.follows FOR SELECT TO authenticated USING (true);

-- 2. gallery_comments: enforce album visibility
DROP POLICY IF EXISTS "comments read" ON public.gallery_comments;
CREATE POLICY "comments read" ON public.gallery_comments
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.gallery_items i
      JOIN public.gallery_albums a ON a.id = i.album_id
      WHERE i.id = gallery_comments.item_id
        AND (
          a.is_public = true
          OR a.created_by = auth.uid()
          OR i.uploader_id = auth.uid()
          OR (a.club_id IS NOT NULL AND public.is_club_member(a.club_id, auth.uid()))
          OR public.has_role(auth.uid(), 'admin'::app_role)
        )
    )
  );

-- 3. gallery_likes: enforce album visibility
DROP POLICY IF EXISTS "likes read" ON public.gallery_likes;
CREATE POLICY "likes read" ON public.gallery_likes
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.gallery_items i
      JOIN public.gallery_albums a ON a.id = i.album_id
      WHERE i.id = gallery_likes.item_id
        AND (
          a.is_public = true
          OR a.created_by = auth.uid()
          OR i.uploader_id = auth.uid()
          OR (a.club_id IS NOT NULL AND public.is_club_member(a.club_id, auth.uid()))
          OR public.has_role(auth.uid(), 'admin'::app_role)
        )
    )
  );

-- 4. sessions.qr_token: hide from direct column reads (and from Realtime payloads).
--    Access via SECURITY DEFINER RPCs scoped to participants/host.
REVOKE SELECT (qr_token) ON public.sessions FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_session_qr_token(_session_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE _t text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_session_unlocked(_session_id, auth.uid())
     AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT qr_token INTO _t FROM public.sessions WHERE id = _session_id;
  RETURN _t;
END $$;

CREATE OR REPLACE FUNCTION public.verify_session_qr_token(_session_id uuid, _token text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions
    WHERE id = _session_id AND qr_token = _token
  );
$$;

REVOKE EXECUTE ON FUNCTION public.get_session_qr_token(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.verify_session_qr_token(uuid, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_session_qr_token(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_session_qr_token(uuid, text) TO authenticated;

-- 5. email_send_log: add explicit admin-only SELECT policy (clarifies intent)
DROP POLICY IF EXISTS "admins can read send log" ON public.email_send_log;
CREATE POLICY "admins can read send log"
  ON public.email_send_log FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  );
