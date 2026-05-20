CREATE OR REPLACE FUNCTION public.record_player_share(
  _session_id uuid,
  _mood text,
  _channel text,
  _caption text DEFAULT NULL::text,
  _caption_source text DEFAULT 'template'::text
)
RETURNS TABLE(id uuid, token text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _token text;
  _id uuid;
  _is_joined boolean;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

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
    SELECT 1
    FROM public.sessions s
    WHERE s.id = _session_id
      AND s.host_id = _uid
  ) OR EXISTS (
    SELECT 1
    FROM public.session_participants sp
    WHERE sp.session_id = _session_id
      AND sp.user_id = _uid
      AND sp.status IN ('joined','attended')
  ) INTO _is_joined;

  IF NOT _is_joined THEN
    RAISE EXCEPTION 'Only joined participants can create a player share';
  END IF;

  _token := encode(extensions.gen_random_bytes(12), 'hex');

  INSERT INTO public.player_shares(
    sharer_user_id,
    session_id,
    mood,
    channel,
    token,
    caption,
    caption_source
  ) VALUES (
    _uid,
    _session_id,
    _mood,
    _channel,
    _token,
    _caption,
    COALESCE(_caption_source, 'template')
  ) RETURNING player_shares.id INTO _id;

  PERFORM public.award_xp(
    _uid,
    1,
    'player_shared'::public.xp_reason,
    'player_share',
    _id
  );

  RETURN QUERY SELECT _id, _token;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.record_player_share(uuid, text, text, text, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.record_player_share(uuid, text, text, text, text) TO authenticated;