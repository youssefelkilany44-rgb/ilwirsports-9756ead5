-- MVP audit log
CREATE TABLE IF NOT EXISTS public.mvp_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL,
  award_id uuid,
  actor_id uuid,
  target_user_id uuid,
  action text NOT NULL,
  category public.mvp_category,
  reason text,
  ai_suggested boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mvp_audit_session ON public.mvp_audit_log(session_id);
CREATE INDEX IF NOT EXISTS idx_mvp_audit_target ON public.mvp_audit_log(target_user_id);
CREATE INDEX IF NOT EXISTS idx_mvp_audit_created ON public.mvp_audit_log(created_at DESC);

ALTER TABLE public.mvp_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can view mvp audit" ON public.mvp_audit_log;
CREATE POLICY "Staff can view mvp audit"
  ON public.mvp_audit_log FOR SELECT
  USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "No direct mvp audit insert" ON public.mvp_audit_log;
CREATE POLICY "No direct mvp audit insert"
  ON public.mvp_audit_log FOR INSERT WITH CHECK (false);

-- Update award fn to write audit + keep all other behavior
CREATE OR REPLACE FUNCTION public.award_session_mvp(
  _session_id uuid,
  _user_id uuid,
  _category public.mvp_category,
  _reason text DEFAULT NULL,
  _ai_suggested boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
  _status public.session_status;
  _attended boolean;
  _award_id uuid;
  _xp int;
  _reason_enum xp_reason;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT host_id, status INTO _host, _status FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can award MVP'; END IF;
  IF _user_id = _host THEN RAISE EXCEPTION 'Host cannot award themselves'; END IF;

  IF _status NOT IN ('completed') THEN
    IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = _session_id AND start_at < now()) THEN
      RAISE EXCEPTION 'Session is not complete yet';
    END IF;
  END IF;

  SELECT (status IN ('attended','joined') AND attended_at IS NOT NULL)
    INTO _attended
    FROM public.session_participants
   WHERE session_id = _session_id AND user_id = _user_id;
  IF NOT COALESCE(_attended, false) THEN
    RAISE EXCEPTION 'Player did not attend this session';
  END IF;

  INSERT INTO public.session_mvp_awards(session_id, user_id, category, awarded_by, reason, ai_suggested)
    VALUES (_session_id, _user_id, _category, _uid, _reason, COALESCE(_ai_suggested, false))
    ON CONFLICT (session_id, category) DO UPDATE
      SET user_id = EXCLUDED.user_id,
          reason = EXCLUDED.reason,
          awarded_by = EXCLUDED.awarded_by,
          ai_suggested = EXCLUDED.ai_suggested,
          created_at = now()
    RETURNING id INTO _award_id;

  CASE _category
    WHEN 'mvp' THEN _xp := 120; _reason_enum := 'mvp_award';
    WHEN 'leadership' THEN _xp := 80; _reason_enum := 'leadership_award';
    WHEN 'workrate' THEN _xp := 80; _reason_enum := 'workrate_award';
    WHEN 'respect' THEN _xp := 60; _reason_enum := 'respect_award';
    WHEN 'most_improved' THEN _xp := 50; _reason_enum := 'most_improved_award';
    WHEN 'brotherhood' THEN _xp := 40; _reason_enum := 'brotherhood_award';
  END CASE;

  PERFORM public.award_xp(_user_id, _xp, _reason_enum, 'session_mvp_award', _award_id,
    jsonb_build_object('session_id', _session_id, 'category', _category::text));

  INSERT INTO public.notifications(user_id, type, title, body, link)
  VALUES (
    _user_id,
    'mvp_award',
    CASE _category
      WHEN 'mvp' THEN 'You were named Session MVP'
      WHEN 'leadership' THEN 'Leadership recognized'
      WHEN 'workrate' THEN 'Workrate noticed'
      WHEN 'respect' THEN 'Respect earned'
      WHEN 'most_improved' THEN 'Most improved this session'
      WHEN 'brotherhood' THEN 'Brotherhood award'
    END,
    COALESCE(_reason, 'The host recognized your contribution.'),
    '/sessions/' || _session_id::text
  );

  INSERT INTO public.mvp_audit_log(
    session_id, award_id, actor_id, target_user_id, action, category, reason, ai_suggested, metadata
  ) VALUES (
    _session_id, _award_id, _uid, _user_id, 'award', _category, _reason,
    COALESCE(_ai_suggested, false), '{}'::jsonb
  );

  RETURN _award_id;
END $$;

-- Revoke fn: notify user + audit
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
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT a.session_id, a.created_at, s.host_id, a.user_id, a.category, a.reason, a.ai_suggested
    INTO _sid, _created, _host, _target, _cat, _reason, _ai
    FROM public.session_mvp_awards a
    JOIN public.sessions s ON s.id = a.session_id
    WHERE a.id = _award_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Award not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can revoke an award'; END IF;
  IF _created < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Awards can only be revoked within 24 hours';
  END IF;

  DELETE FROM public.session_mvp_awards WHERE id = _award_id;

  -- Notify revoked user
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

-- Log suggestion view (for fairness audit)
CREATE OR REPLACE FUNCTION public.log_mvp_suggestion_view(
  _session_id uuid,
  _candidate_ids uuid[]
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL OR _host <> _uid THEN RETURN; END IF;
  INSERT INTO public.mvp_audit_log(
    session_id, actor_id, action, metadata
  ) VALUES (
    _session_id, _uid, 'suggestions_view',
    jsonb_build_object('candidate_ids', COALESCE(_candidate_ids, ARRAY[]::uuid[]))
  );
END $$;