-- Track when an invite was last redeemed and who revoked it
ALTER TABLE public.session_invites
  ADD COLUMN IF NOT EXISTS last_used_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS revoked_by uuid;

-- Update redeem RPC to stamp last_used_at on redemption
CREATE OR REPLACE FUNCTION public.redeem_session_invite(_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _sid uuid;
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT session_id INTO _sid FROM public.session_invites
   WHERE token = _token AND revoked_at IS NULL
     AND (expires_at IS NULL OR expires_at > now())
   LIMIT 1;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Invalid or expired invite'; END IF;
  INSERT INTO public.session_invites(session_id, created_by, invited_user_id)
    VALUES (_sid, _uid, _uid)
    ON CONFLICT DO NOTHING;
  UPDATE public.session_invites
     SET used_count = used_count + 1,
         last_used_at = now()
   WHERE token = _token;
  RETURN _sid;
END$function$;