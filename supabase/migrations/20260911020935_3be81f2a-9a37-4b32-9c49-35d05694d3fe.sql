CREATE OR REPLACE FUNCTION public.list_public_flex_players(
  _season_id uuid DEFAULT NULL,
  _user_id uuid DEFAULT NULL,
  _user_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  season_id uuid,
  user_id uuid,
  division_id uuid,
  rating numeric,
  rating_deviation numeric,
  status text,
  joined_at timestamptz,
  club_id uuid,
  display_name text,
  avatar_url text,
  display_tier text,
  club_name text,
  club_logo_url text,
  club_listing_kind text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    fp.id,
    fp.season_id,
    fp.user_id,
    fp.division_id,
    fp.rating,
    fp.rating_deviation,
    fp.status,
    fp.joined_at,
    fp.club_id,
    p.display_name,
    p.avatar_url,
    p.display_tier,
    c.name,
    c.logo_url,
    c.listing_kind
  FROM public.flex_players fp
  JOIN public.league_seasons s ON s.id = fp.season_id
  JOIN public.leagues l ON l.id = s.league_id
  LEFT JOIN public.profiles p ON p.id = fp.user_id AND p.is_public = true
  LEFT JOIN public.clubs c ON c.id = fp.club_id AND c.is_public = true AND c.suspended = false
  WHERE s.status <> 'draft'::public.league_season_status
    AND l.status <> 'draft'::public.league_status
    AND l.review_status = 'approved'::public.competition_review_status
    AND (_season_id IS NULL OR fp.season_id = _season_id)
    AND (_user_id IS NULL OR fp.user_id = _user_id)
    AND (_user_ids IS NULL OR fp.user_id = ANY(_user_ids))
    AND (p.id IS NOT NULL OR auth.uid() = fp.user_id);
$$;

REVOKE ALL ON FUNCTION public.list_public_flex_players(uuid, uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_flex_players(uuid, uuid, uuid[]) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_public_flex_rating_history(
  _user_id uuid,
  _limit integer DEFAULT 200
)
RETURNS TABLE (
  rating_after numeric,
  computed_at timestamptz,
  season_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT h.rating_after, h.computed_at, h.season_id
  FROM public.flex_rating_history h
  JOIN public.league_seasons s ON s.id = h.season_id
  JOIN public.leagues l ON l.id = s.league_id
  JOIN public.profiles p ON p.id = h.user_id AND p.is_public = true
  WHERE h.user_id = _user_id
    AND s.status <> 'draft'::public.league_season_status
    AND l.status <> 'draft'::public.league_status
    AND l.review_status = 'approved'::public.competition_review_status
  ORDER BY h.computed_at ASC
  LIMIT LEAST(GREATEST(COALESCE(_limit, 200), 1), 200);
$$;

REVOKE ALL ON FUNCTION public.list_public_flex_rating_history(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_flex_rating_history(uuid, integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.issue_qr_nonce(_session_id uuid)
RETURNS TABLE(nonce text, issued_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _recent int;
  _new_nonce text;
  _exp timestamptz;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT count(*) INTO _recent
    FROM public.session_qr_nonces
    WHERE user_id = _uid AND session_id = _session_id
      AND issued_at > now() - interval '1 minute';
  IF _recent >= 6 THEN
    RAISE EXCEPTION 'QR refresh rate limit reached. Try again in a moment.';
  END IF;
  _new_nonce := encode(extensions.gen_random_bytes(18), 'hex');
  _exp := now() + interval '30 seconds';
  INSERT INTO public.session_qr_nonces(session_id, user_id, nonce, expires_at)
    VALUES (_session_id, _uid, _new_nonce, _exp);
  RETURN QUERY SELECT _new_nonce, now(), _exp;
END $$;
REVOKE ALL ON FUNCTION public.issue_qr_nonce(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_qr_nonce(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.wishlists_set_token()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.unsubscribe_token IS NULL THEN
    NEW.unsubscribe_token := encode(extensions.gen_random_bytes(24), 'hex');
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wishlists_set_token() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wishlists_set_token() TO service_role;

CREATE OR REPLACE FUNCTION public.record_player_share(
  _session_id uuid,
  _mood text,
  _channel text,
  _caption text DEFAULT NULL,
  _caption_source text DEFAULT 'template'
)
RETURNS TABLE(id uuid, token text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _token text;
  _id uuid;
  _is_joined boolean;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _mood NOT IN ('joined','squad_needed','last_spots','live','mvp_completed') THEN
    RAISE EXCEPTION 'Invalid mood: %', _mood;
  END IF;
  IF _channel NOT IN ('whatsapp','instagram','copy','download','native','other') THEN
    RAISE EXCEPTION 'Invalid channel: %', _channel;
  END IF;
  IF _caption IS NOT NULL AND length(_caption) > 600 THEN
    RAISE EXCEPTION 'Caption too long';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _uid
  ) OR EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.session_id = _session_id AND sp.user_id = _uid
      AND sp.status IN ('joined','attended')
  ) INTO _is_joined;
  IF NOT _is_joined THEN
    RAISE EXCEPTION 'Only joined participants can create a player share';
  END IF;
  _token := encode(extensions.gen_random_bytes(12), 'hex');
  INSERT INTO public.player_shares(
    sharer_user_id, session_id, mood, channel, token, caption, caption_source
  ) VALUES (
    _uid, _session_id, _mood, _channel, _token, _caption,
    COALESCE(_caption_source, 'template')
  ) RETURNING player_shares.id INTO _id;
  PERFORM public.award_xp(
    _uid, 1, 'player_shared'::public.xp_reason,
    'player_share', _id,
    jsonb_build_object('mood', _mood, 'channel', _channel)
  );
  RETURN QUERY SELECT _id, _token;
END;
$$;
REVOKE ALL ON FUNCTION public.record_player_share(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_player_share(uuid, text, text, text, text) TO authenticated, service_role;