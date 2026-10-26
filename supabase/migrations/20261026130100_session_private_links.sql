-- 023 T11: private session links (FR-012). The WhatsApp group invite is readable only by the host,
-- staff, and players who are active in the session. Never exposed to guests, OG or SSR.
-- New table and RPC only. Depends on public.session_lineup_player_active (20261026130000).

SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.session_private_links (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  whatsapp_group_url text NOT NULL
    CHECK (whatsapp_group_url ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

ALTER TABLE public.session_private_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.session_private_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.session_private_links TO authenticated;

CREATE POLICY "session_private_links read host staff or active player"
  ON public.session_private_links
  FOR SELECT
  TO authenticated
  USING (
    public.is_session_host(session_private_links.session_id, auth.uid())
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.session_lineup_player_active(session_private_links.session_id, auth.uid())
  );

-- Host or staff only. A blank value removes the link. Anything that is not an https WhatsApp invite
-- is refused with INVALID_LINK before the table CHECK can raise a raw error.
CREATE OR REPLACE FUNCTION public.host_set_session_whatsapp_link(p_session_id uuid, p_url text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
  v_url text := NULLIF(btrim(p_url), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT s.host_id INTO v_host FROM public.sessions s WHERE s.id = p_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (v_host = v_uid OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  IF v_url IS NULL THEN
    DELETE FROM public.session_private_links l WHERE l.session_id = p_session_id;
    RETURN jsonb_build_object('session_id', p_session_id, 'saved', false);
  END IF;

  IF v_url !~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,}$' THEN
    RAISE EXCEPTION 'INVALID_LINK' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.session_private_links (session_id, whatsapp_group_url, updated_at, updated_by)
  VALUES (p_session_id, v_url, now(), v_uid)
  ON CONFLICT (session_id) DO UPDATE
    SET whatsapp_group_url = EXCLUDED.whatsapp_group_url,
        updated_at = now(),
        updated_by = v_uid;

  RETURN jsonb_build_object('session_id', p_session_id, 'saved', true);
END
$$;

REVOKE ALL ON FUNCTION public.host_set_session_whatsapp_link(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_set_session_whatsapp_link(uuid, text) TO authenticated;
