SET lock_timeout = '8s';
DROP POLICY IF EXISTS memberships_update_admin ON public.club_memberships;
CREATE POLICY memberships_update_admin ON public.club_memberships
  FOR UPDATE TO authenticated
  USING (public.is_club_admin(club_id, auth.uid()) AND user_id <> auth.uid())
  WITH CHECK (public.is_club_admin(club_id, auth.uid()) AND user_id <> auth.uid());

CREATE OR REPLACE FUNCTION public.record_share_referral(_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid UUID := auth.uid();
  _share RECORD;
  _inserted BOOLEAN := false;
  _ref_id UUID;
  _total INT;
  _new_level INT;
  _prev_level INT;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF _token IS NULL OR length(_token) < 8 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_token');
  END IF;

  SELECT id, sharer_user_id, session_id INTO _share
    FROM public.player_shares WHERE token = _token LIMIT 1;
  IF _share.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_token');
  END IF;
  IF _share.sharer_user_id = _uid THEN
    RETURN jsonb_build_object('ok', true, 'self', true, 'session_id', _share.session_id);
  END IF;

  -- Share links from players who left or were removed no longer earn rewards.
  IF EXISTS (
    SELECT 1 FROM public.session_participants sp
     WHERE sp.session_id = _share.session_id
       AND sp.user_id = _share.sharer_user_id
       AND sp.status::text IN ('left', 'kicked')
  ) THEN
    RETURN jsonb_build_object('ok', true, 'recorded', false, 'reason', 'sharer_inactive', 'session_id', _share.session_id);
  END IF;

  INSERT INTO public.share_referral_joins(share_id, sharer_user_id, joined_user_id, session_id)
  VALUES (_share.id, _share.sharer_user_id, _uid, _share.session_id)
  ON CONFLICT (share_id, joined_user_id) DO NOTHING
  RETURNING id INTO _ref_id;

  IF _ref_id IS NOT NULL THEN
    _inserted := true;
    PERFORM public.award_xp(
      _share.sharer_user_id, 5, 'share_referral_join'::xp_reason,
      'share_referral', _ref_id,
      jsonb_build_object('share_id', _share.id, 'joined_user', _uid)
    );
    SELECT count(*) INTO _total FROM public.share_referral_joins
      WHERE sharer_user_id = _share.sharer_user_id;
    _new_level := 1 + (_total / 3);
    _prev_level := 1 + ((_total - 1) / 3);
    IF _total > 0 AND _new_level > _prev_level THEN
      PERFORM public.award_xp(
        _share.sharer_user_id, 10, 'community_builder_bonus'::xp_reason,
        'community_builder', _ref_id,
        jsonb_build_object('new_level', _new_level, 'referrals', _total)
      );
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'recorded', _inserted, 'session_id', _share.session_id);
END;
$function$;