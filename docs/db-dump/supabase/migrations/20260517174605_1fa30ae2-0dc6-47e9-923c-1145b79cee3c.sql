
-- Harden revoke: idempotent, race-safe via SELECT ... FOR UPDATE
CREATE OR REPLACE FUNCTION public.revoke_session_mvp(_award_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _created timestamptz;
  _sid uuid;
  _target uuid;
  _cat public.mvp_category;
  _reason text;
  _ai boolean;
  _deleted int;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  -- Lock the award row to prevent concurrent revokes
  SELECT a.session_id, a.created_at, s.host_id, a.user_id, a.category, a.reason, a.ai_suggested
    INTO _sid, _created, _host, _target, _cat, _reason, _ai
    FROM public.session_mvp_awards a
    JOIN public.sessions s ON s.id = a.session_id
    WHERE a.id = _award_id
    FOR UPDATE OF a;

  -- Already revoked (or never existed): treat as idempotent no-op
  IF _host IS NULL THEN
    RETURN false;
  END IF;

  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can revoke an award'; END IF;
  IF _created < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Awards can only be revoked within 24 hours';
  END IF;

  DELETE FROM public.session_mvp_awards WHERE id = _award_id;
  GET DIAGNOSTICS _deleted = ROW_COUNT;
  IF _deleted = 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (
    _target,
    'mvp_revoked',
    'An MVP award was revoked',
    'The host revoked a recognition within the 24-hour window.',
    '/sessions/' || _sid::text
  );

  INSERT INTO public.mvp_audit_log(
    session_id, award_id, actor_id, target_user_id, action, category, reason, ai_suggested, metadata
  ) VALUES (
    _sid, _award_id, _uid, _target, 'revoke', _cat, _reason, COALESCE(_ai, false),
    jsonb_build_object('original_created_at', _created)
  );

  RETURN true;
END $$;

CREATE INDEX IF NOT EXISTS idx_mvp_audit_action ON public.mvp_audit_log(action);
CREATE INDEX IF NOT EXISTS idx_mvp_audit_category ON public.mvp_audit_log(category);
CREATE INDEX IF NOT EXISTS idx_mvp_audit_actor ON public.mvp_audit_log(actor_id);
