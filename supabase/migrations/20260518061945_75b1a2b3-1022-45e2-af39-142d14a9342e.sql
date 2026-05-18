-- 1. New XP reasons for player share + community builder
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'player_shared';
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'share_referral_join';
ALTER TYPE public.xp_reason ADD VALUE IF NOT EXISTS 'community_builder_bonus';

-- 2. player_shares — every share a player creates
CREATE TABLE IF NOT EXISTS public.player_shares (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  sharer_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  mood TEXT NOT NULL CHECK (mood IN ('joined','squad_needed','last_spots','live','mvp_completed')),
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','instagram','copy','download','native','other')),
  token TEXT NOT NULL UNIQUE,
  caption TEXT,
  caption_source TEXT CHECK (caption_source IN ('ai','template','custom')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_shares_sharer_idx ON public.player_shares(sharer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS player_shares_session_idx ON public.player_shares(session_id, created_at DESC);

ALTER TABLE public.player_shares ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Players can insert their own shares"
  ON public.player_shares FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sharer_user_id);

CREATE POLICY "Players can view their own shares"
  ON public.player_shares FOR SELECT TO authenticated
  USING (auth.uid() = sharer_user_id);

CREATE POLICY "Session hosts can view shares for their session"
  ON public.player_shares FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sessions s
      WHERE s.id = session_id AND s.host_id = auth.uid()
    )
  );

-- 3. share_referral_joins — populated by SECURITY DEFINER function only
CREATE TABLE IF NOT EXISTS public.share_referral_joins (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  share_id UUID NOT NULL REFERENCES public.player_shares(id) ON DELETE CASCADE,
  sharer_user_id UUID NOT NULL,
  joined_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (share_id, joined_user_id)
);
CREATE INDEX IF NOT EXISTS share_referral_joins_sharer_idx ON public.share_referral_joins(sharer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS share_referral_joins_joined_idx ON public.share_referral_joins(joined_user_id);

ALTER TABLE public.share_referral_joins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users see referrals they are part of"
  ON public.share_referral_joins FOR SELECT TO authenticated
  USING (auth.uid() = sharer_user_id OR auth.uid() = joined_user_id);

-- Insert is intentionally NOT permitted via RLS; only the SECURITY DEFINER
-- function below may write to this table.

-- 4. record_player_share — create a share + token + 1 XP to sharer
CREATE OR REPLACE FUNCTION public.record_player_share(
  _session_id UUID,
  _mood TEXT,
  _channel TEXT,
  _caption TEXT DEFAULT NULL,
  _caption_source TEXT DEFAULT 'template'
)
RETURNS TABLE(id UUID, token TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _token TEXT;
  _id UUID;
  _is_joined BOOLEAN;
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

  -- Sharer must be a joined participant OR the host of the session
  SELECT EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = _session_id AND s.host_id = _uid
  ) OR EXISTS (
    SELECT 1 FROM public.session_participants sp
    WHERE sp.session_id = _session_id AND sp.user_id = _uid
      AND sp.status IN ('joined','attended')
  ) INTO _is_joined;
  IF NOT _is_joined THEN
    RAISE EXCEPTION 'Only joined participants can create a player share';
  END IF;

  _token := encode(gen_random_bytes(12), 'hex');

  INSERT INTO public.player_shares(
    sharer_user_id, session_id, mood, channel, token, caption, caption_source
  ) VALUES (
    _uid, _session_id, _mood, _channel, _token, _caption,
    COALESCE(_caption_source, 'template')
  ) RETURNING player_shares.id INTO _id;

  -- 1 XP for sharing (capped naturally via xp_events conflict + reason cooldowns elsewhere)
  PERFORM public.award_xp(
    _uid, 1, 'player_shared'::xp_reason,
    'player_share', _id,
    jsonb_build_object('mood', _mood, 'channel', _channel)
  );

  RETURN QUERY SELECT _id, _token;
END;
$$;

-- 5. record_share_referral — called when a user joins via a share token
CREATE OR REPLACE FUNCTION public.record_share_referral(_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _share RECORD;
  _inserted BOOLEAN := false;
  _ref_id UUID;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _token IS NULL OR length(_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_token');
  END IF;

  SELECT id, sharer_user_id, session_id
    INTO _share
    FROM public.player_shares
    WHERE token = _token
    LIMIT 1;
  IF _share.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_token');
  END IF;
  -- Sharer cannot self-refer
  IF _share.sharer_user_id = _uid THEN
    RETURN jsonb_build_object('ok', true, 'self', true, 'session_id', _share.session_id);
  END IF;

  INSERT INTO public.share_referral_joins(
    share_id, sharer_user_id, joined_user_id, session_id
  ) VALUES (
    _share.id, _share.sharer_user_id, _uid, _share.session_id
  )
  ON CONFLICT (share_id, joined_user_id) DO NOTHING
  RETURNING id INTO _ref_id;

  IF _ref_id IS NOT NULL THEN
    _inserted := true;
    PERFORM public.award_xp(
      _share.sharer_user_id, 5, 'share_referral_join'::xp_reason,
      'share_referral', _ref_id,
      jsonb_build_object('share_id', _share.id, 'joined_user', _uid)
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'recorded', _inserted,
    'session_id', _share.session_id
  );
END;
$$;

-- 6. community_builder_stats — per-user totals
CREATE OR REPLACE VIEW public.community_builder_stats
WITH (security_invoker = true)
AS
SELECT
  u.id AS user_id,
  COALESCE(s.shares_count, 0)   AS shares_count,
  COALESCE(r.referrals_count, 0) AS referrals_count,
  1 + (COALESCE(r.referrals_count, 0) / 3) AS builder_level
FROM auth.users u
LEFT JOIN (
  SELECT sharer_user_id, count(*)::int AS shares_count
  FROM public.player_shares
  GROUP BY sharer_user_id
) s ON s.sharer_user_id = u.id
LEFT JOIN (
  SELECT sharer_user_id, count(*)::int AS referrals_count
  FROM public.share_referral_joins
  GROUP BY sharer_user_id
) r ON r.sharer_user_id = u.id;

GRANT SELECT ON public.community_builder_stats TO authenticated;