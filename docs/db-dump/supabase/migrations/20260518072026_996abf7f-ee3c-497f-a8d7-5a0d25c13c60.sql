CREATE TABLE IF NOT EXISTS public.session_invite_joins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_id uuid NOT NULL REFERENCES public.session_invites(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sij_invite ON public.session_invite_joins(invite_id, joined_at DESC);
CREATE INDEX IF NOT EXISTS idx_sij_session ON public.session_invite_joins(session_id, joined_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sij_unique ON public.session_invite_joins(invite_id, user_id);

ALTER TABLE public.session_invite_joins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "invite joins host read"
ON public.session_invite_joins FOR SELECT
TO authenticated
USING (
  public.is_session_host(session_id, auth.uid())
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR user_id = auth.uid()
);

CREATE OR REPLACE FUNCTION public.redeem_session_invite(_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _sid uuid;
  _iid uuid;
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT id, session_id INTO _iid, _sid FROM public.session_invites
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
  INSERT INTO public.session_invite_joins(invite_id, session_id, user_id)
    VALUES (_iid, _sid, _uid)
    ON CONFLICT (invite_id, user_id) DO NOTHING;
  RETURN _sid;
END$function$;