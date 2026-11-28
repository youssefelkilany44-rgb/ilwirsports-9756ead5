SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.redeem_session_invite(_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _sid uuid;
  _iid uuid;
  _exp timestamptz;
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT id, session_id, expires_at INTO _iid, _sid, _exp FROM public.session_invites
   WHERE token = _token AND revoked_at IS NULL
     AND (expires_at IS NULL OR expires_at > now())
   LIMIT 1;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Invalid or expired invite'; END IF;
  INSERT INTO public.session_invites(session_id, created_by, invited_user_id, expires_at)
    VALUES (_sid, _uid, _uid, _exp)
    ON CONFLICT DO NOTHING;
  UPDATE public.session_invites
     SET used_count = used_count + 1,
         last_used_at = now()
   WHERE token = _token;
  INSERT INTO public.session_invite_joins(invite_id, session_id, user_id)
    VALUES (_iid, _sid, _uid)
    ON CONFLICT (invite_id, user_id) DO NOTHING;
  RETURN _sid;
END$function$;

CREATE OR REPLACE FUNCTION public.cascade_session_invite_revocation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS NULL AND NEW.token IS NOT NULL THEN
    UPDATE public.session_invites si
       SET revoked_at = NEW.revoked_at, revoked_by = NEW.revoked_by
      FROM public.session_invite_joins j
     WHERE j.invite_id = NEW.id
       AND si.session_id = NEW.session_id
       AND si.invited_user_id = j.user_id
       AND si.created_by = j.user_id
       AND si.id <> NEW.id
       AND si.revoked_at IS NULL;
  END IF;
  RETURN NEW;
END$function$;

REVOKE EXECUTE ON FUNCTION public.cascade_session_invite_revocation() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cascade_session_invite_revocation ON public.session_invites;
CREATE TRIGGER trg_cascade_session_invite_revocation
AFTER UPDATE OF revoked_at ON public.session_invites
FOR EACH ROW EXECUTE FUNCTION public.cascade_session_invite_revocation();

UPDATE public.session_invites si
   SET revoked_at = src.revoked_at, revoked_by = src.revoked_by
  FROM public.session_invites src
  JOIN public.session_invite_joins j ON j.invite_id = src.id
 WHERE src.revoked_at IS NOT NULL
   AND src.token IS NOT NULL
   AND si.session_id = src.session_id
   AND si.invited_user_id = j.user_id
   AND si.created_by = j.user_id
   AND si.id <> src.id
   AND si.revoked_at IS NULL;