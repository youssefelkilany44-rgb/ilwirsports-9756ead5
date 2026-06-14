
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

  -- Friendly notification for the sharer. Pull the joining user's display
  -- name for personalisation but fall back gracefully.
  SELECT COALESCE(NULLIF(display_name, ''), NULLIF(username, ''), 'Someone')
    INTO _joined_name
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
      '/profile'
    );
  EXCEPTION WHEN OTHERS THEN
    -- Never fail the credit if the notification insert fails.
    NULL;
  END;

  RETURN jsonb_build_object('ok', true, 'recorded', true, 'sharer_id', _sharer_id);
END;
$function$;

-- Lifetime card-referral count for a user. SECURITY DEFINER so it can read
-- xp_events without exposing the table broadly.
CREATE OR REPLACE FUNCTION public.get_card_referral_count(_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(COUNT(*), 0)::int
  FROM public.xp_events
  WHERE user_id = _user_id
    AND reason = 'share_referral_join'::xp_reason
    AND ref_type = 'card_referral';
$function$;

GRANT EXECUTE ON FUNCTION public.get_card_referral_count(uuid) TO authenticated, anon;
