
CREATE OR REPLACE FUNCTION public.record_card_referral(_sharer_handle text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _sharer_id uuid;
  _existing uuid;
  _joined_name text;
  _joined_handle text;
BEGIN
  IF _uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_authenticated');
  END IF;
  IF _sharer_handle IS NULL OR length(trim(_sharer_handle)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_handle');
  END IF;

  SELECT id INTO _sharer_id
  FROM public.profiles
  WHERE lower(username) = lower(trim(_sharer_handle))
  LIMIT 1;

  IF _sharer_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unknown_sharer');
  END IF;

  IF _sharer_id = _uid THEN
    RETURN jsonb_build_object('ok', true, 'self', true);
  END IF;

  SELECT id INTO _existing
  FROM public.xp_events
  WHERE reason = 'share_referral_join'::xp_reason
    AND ref_type = 'card_referral'
    AND (
      (metadata->>'joined_user_id')::uuid = _uid
      OR (user_id = _sharer_id AND (metadata->>'joined_user_id')::uuid = _uid)
    )
  LIMIT 1;

  IF _existing IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'recorded', false, 'reason', 'already_credited');
  END IF;

  PERFORM public.award_xp(
    _sharer_id,
    50,
    'share_referral_join'::xp_reason,
    'card_referral',
    NULL,
    jsonb_build_object(
      'joined_user_id', _uid,
      'sharer_handle', lower(trim(_sharer_handle)),
      'source', 'player_card'
    )
  );

  SELECT
    COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Someone'),
    NULLIF(username, '')
    INTO _joined_name, _joined_handle
  FROM public.profiles
  WHERE id = _uid
  LIMIT 1;

  BEGIN
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      _sharer_id,
      'share_referral_join',
      COALESCE(_joined_name, 'Someone') || ' joined from your card',
      'You earned +50 XP for growing the ILWIR community 🎉',
      CASE
        WHEN _joined_handle IS NOT NULL THEN '/u/' || _joined_handle
        ELSE '/profile'
      END
    );
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN jsonb_build_object('ok', true, 'recorded', true, 'sharer_id', _sharer_id);
END;
$function$;

-- Top community builders by card referrals.
-- _window: 'month' | 'all'   _limit: cap 50
CREATE OR REPLACE FUNCTION public.get_top_card_referrers(_window text DEFAULT 'all', _limit int DEFAULT 10)
 RETURNS TABLE (
   user_id uuid,
   username text,
   display_name text,
   avatar_url text,
   referrals int,
   rank int
 )
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT xe.user_id, COUNT(*)::int AS referrals
    FROM public.xp_events xe
    WHERE xe.reason = 'share_referral_join'::xp_reason
      AND xe.ref_type = 'card_referral'
      AND (
        _window <> 'month'
        OR xe.created_at >= date_trunc('month', now())
      )
    GROUP BY xe.user_id
  )
  SELECT
    b.user_id,
    p.username,
    COALESCE(NULLIF(p.display_name, ''), p.username) AS display_name,
    p.avatar_url,
    b.referrals,
    (ROW_NUMBER() OVER (ORDER BY b.referrals DESC, b.user_id))::int AS rank
  FROM base b
  JOIN public.profiles p ON p.id = b.user_id
  ORDER BY b.referrals DESC, b.user_id
  LIMIT LEAST(GREATEST(_limit, 1), 50);
$function$;

GRANT EXECUTE ON FUNCTION public.get_top_card_referrers(text, int) TO authenticated, anon;
