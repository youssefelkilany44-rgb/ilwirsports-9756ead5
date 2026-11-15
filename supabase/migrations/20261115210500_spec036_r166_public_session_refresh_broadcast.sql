-- Spec036 R166: public-session-only, payload-free Realtime invalidation.
-- No replication of session_reviews or private gallery rows into supabase_realtime.
-- This migration is forward only, with short DDL locks. Test via BEGIN/ROLLBACK first.
SET lock_timeout = '8s';
SET statement_timeout = '30s';

CREATE OR REPLACE FUNCTION public.ilwir_r166_emit_public_session_refresh(_session_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF _session_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.sessions AS s
     WHERE s.id = _session_id AND s.visibility = 'public'
  ) THEN
    RETURN;
  END IF;

  -- Public channel but no names, review text, ratings, photos, IDs, or XP.
  -- All data is fetched again through the existing policy-aware server functions.
  BEGIN
    PERFORM realtime.send(
      pg_catalog.jsonb_build_object('version', 1),
      'refresh',
      'ilwir-public-session:' || _session_id::text,
      false
    );
  EXCEPTION WHEN OTHERS THEN
    -- A temporary websocket/broadcast problem cannot roll back a review,
    -- moderator action or gallery upload. The client also polls on a timer.
    RAISE WARNING 'ILWIR public refresh unavailable';
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.ilwir_r166_emit_public_session_refresh(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ilwir_r166_public_session_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session_id uuid;
  v_album_id uuid;
  v_visible_old boolean := false;
  v_visible_new boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'session_reviews' THEN
    IF TG_OP <> 'INSERT' THEN
      v_visible_old := OLD.status = 'visible' AND COALESCE(OLD.consent_public, false);
      v_session_id := OLD.session_id;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      v_visible_new := NEW.status = 'visible' AND COALESCE(NEW.consent_public, false);
      v_session_id := NEW.session_id;
    END IF;
    IF v_visible_old OR v_visible_new THEN
      PERFORM public.ilwir_r166_emit_public_session_refresh(v_session_id);
    END IF;

  ELSIF TG_TABLE_NAME = 'gallery_items' THEN
    IF TG_OP = 'DELETE' THEN
      v_album_id := OLD.album_id;
    ELSE
      v_album_id := NEW.album_id;
    END IF;
    SELECT a.session_id INTO v_session_id
      FROM public.gallery_albums AS a
      WHERE a.id = v_album_id
        AND a.visibility = 'public'
        AND a.is_public = true
        AND a.hidden_at IS NULL
        AND a.archived_at IS NULL
        AND a.deleted_at IS NULL;
    IF v_session_id IS NOT NULL THEN
      PERFORM public.ilwir_r166_emit_public_session_refresh(v_session_id);
    END IF;

  ELSIF TG_TABLE_NAME = 'gallery_albums' THEN
    IF TG_OP <> 'INSERT' THEN
      v_visible_old := OLD.visibility = 'public' AND OLD.is_public = true
        AND OLD.hidden_at IS NULL AND OLD.archived_at IS NULL AND OLD.deleted_at IS NULL;
      IF v_visible_old THEN
        PERFORM public.ilwir_r166_emit_public_session_refresh(OLD.session_id);
      END IF;
    END IF;
    IF TG_OP <> 'DELETE' THEN
      v_visible_new := NEW.visibility = 'public' AND NEW.is_public = true
        AND NEW.hidden_at IS NULL AND NEW.archived_at IS NULL AND NEW.deleted_at IS NULL;
      -- An old public session has already been notified above. Send a second
      -- signal only if the album becomes public or moves between sessions.
      IF TG_OP = 'INSERT' THEN
        IF v_visible_new THEN PERFORM public.ilwir_r166_emit_public_session_refresh(NEW.session_id); END IF;
      ELSIF v_visible_new AND (NOT v_visible_old OR NEW.session_id IS DISTINCT FROM OLD.session_id) THEN
        PERFORM public.ilwir_r166_emit_public_session_refresh(NEW.session_id);
      END IF;
    END IF;
  END IF;
  RETURN NULL; -- AFTER trigger return value is ignored
END;
$$;
REVOKE ALL ON FUNCTION public.ilwir_r166_public_session_change() FROM PUBLIC;

CREATE TRIGGER ilwir_r166_review_refresh
  AFTER INSERT OR UPDATE OR DELETE ON public.session_reviews
  FOR EACH ROW EXECUTE FUNCTION public.ilwir_r166_public_session_change();
CREATE TRIGGER ilwir_r166_gallery_item_refresh
  AFTER INSERT OR UPDATE OR DELETE ON public.gallery_items
  FOR EACH ROW EXECUTE FUNCTION public.ilwir_r166_public_session_change();
CREATE TRIGGER ilwir_r166_gallery_album_refresh
  AFTER INSERT OR UPDATE OR DELETE ON public.gallery_albums
  FOR EACH ROW EXECUTE FUNCTION public.ilwir_r166_public_session_change();

RESET lock_timeout;
RESET statement_timeout;
