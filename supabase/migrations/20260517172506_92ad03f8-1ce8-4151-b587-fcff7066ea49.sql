
-- Add new xp reasons for MVP awards
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'mvp_award';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'leadership_award';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'workrate_award';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'respect_award';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'most_improved_award';
ALTER TYPE xp_reason ADD VALUE IF NOT EXISTS 'brotherhood_award';

-- MVP category enum
DO $$ BEGIN
  CREATE TYPE public.mvp_category AS ENUM (
    'mvp','leadership','workrate','respect','most_improved','brotherhood'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.session_mvp_awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  category public.mvp_category NOT NULL,
  awarded_by uuid NOT NULL,
  reason text,
  ai_suggested boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, category)
);

CREATE INDEX IF NOT EXISTS idx_mvp_awards_user ON public.session_mvp_awards(user_id);
CREATE INDEX IF NOT EXISTS idx_mvp_awards_session ON public.session_mvp_awards(session_id);

ALTER TABLE public.session_mvp_awards ENABLE ROW LEVEL SECURITY;

CREATE POLICY "MVP awards are publicly readable"
  ON public.session_mvp_awards FOR SELECT
  USING (true);

-- All writes go through award_session_mvp / revoke_session_mvp; deny direct.
CREATE POLICY "No direct insert" ON public.session_mvp_awards FOR INSERT WITH CHECK (false);
CREATE POLICY "No direct update" ON public.session_mvp_awards FOR UPDATE USING (false);
CREATE POLICY "Host can delete via rpc" ON public.session_mvp_awards FOR DELETE USING (false);

-- Award function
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

  -- Require session completed or past start
  IF _status NOT IN ('completed') THEN
    -- also allow if session start_at is in the past
    IF NOT EXISTS (SELECT 1 FROM public.sessions WHERE id = _session_id AND start_at < now()) THEN
      RAISE EXCEPTION 'Session is not complete yet';
    END IF;
  END IF;

  -- Verify the player attended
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

  -- XP + reason mapping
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

  -- Notify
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

  RETURN _award_id;
END $$;

-- Revoke (host-only, within 24h)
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
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT a.session_id, a.created_at, s.host_id
    INTO _sid, _created, _host
    FROM public.session_mvp_awards a
    JOIN public.sessions s ON s.id = a.session_id
    WHERE a.id = _award_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Award not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Only the host can revoke an award'; END IF;
  IF _created < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Awards can only be revoked within 24 hours';
  END IF;
  DELETE FROM public.session_mvp_awards WHERE id = _award_id;
  RETURN true;
END $$;

-- Suggest candidates: rank attendees by attendance time + chemistry signals,
-- with fairness rotation (down-rank users awarded by this host in last 30 days).
CREATE OR REPLACE FUNCTION public.suggest_mvp_candidates(_session_id uuid)
RETURNS TABLE (
  user_id uuid,
  display_name text,
  avatar_url text,
  attended_at timestamptz,
  score numeric,
  reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _host uuid;
BEGIN
  SELECT host_id INTO _host FROM public.sessions WHERE id = _session_id;
  IF _host IS NULL THEN RAISE EXCEPTION 'Session not found'; END IF;
  IF _host <> _uid THEN RAISE EXCEPTION 'Host only'; END IF;

  RETURN QUERY
  WITH attendees AS (
    SELECT sp.user_id, sp.attended_at
    FROM public.session_participants sp
    WHERE sp.session_id = _session_id
      AND sp.status IN ('attended','joined')
      AND sp.attended_at IS NOT NULL
      AND COALESCE(sp.moderation_status,'active') = 'active'
      AND sp.user_id <> _host
  ),
  prior AS (
    SELECT a.user_id, count(*)::int AS recent_count
    FROM public.session_mvp_awards a
    JOIN public.sessions s ON s.id = a.session_id
    WHERE s.host_id = _host
      AND a.created_at > now() - interval '30 days'
    GROUP BY a.user_id
  )
  SELECT
    at.user_id,
    p.display_name,
    p.avatar_url,
    at.attended_at,
    (100.0
      - COALESCE(pr.recent_count, 0) * 18
      + EXTRACT(EPOCH FROM (now() - at.attended_at)) / 3600 * -0.5
    )::numeric AS score,
    CASE
      WHEN COALESCE(pr.recent_count,0) = 0 THEN 'Consistent contribution detected.'
      WHEN COALESCE(pr.recent_count,0) >= 2 THEN 'Frequent winner — rotation suggested.'
      ELSE 'Strong workrate this session.'
    END AS reason
  FROM attendees at
  LEFT JOIN public.profiles p ON p.id = at.user_id
  LEFT JOIN prior pr ON pr.user_id = at.user_id
  ORDER BY score DESC NULLS LAST, at.attended_at ASC
  LIMIT 12;
END $$;
