
CREATE OR REPLACE FUNCTION public.record_card_referral(_sharer_handle text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _sharer_id uuid;
  _existing uuid;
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

  -- Self-referral block
  IF _sharer_id = _uid THEN
    RETURN jsonb_build_object('ok', true, 'self', true);
  END IF;

  -- Idempotency: this referred user must credit a sharer at most once,
  -- and the same (sharer, joined) pair must never double-credit.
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

  RETURN jsonb_build_object('ok', true, 'recorded', true, 'sharer_id', _sharer_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_card_referral(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.record_card_referral(text) TO authenticated;
