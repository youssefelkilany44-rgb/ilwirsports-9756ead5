-- Pillar badges v1 (owner directive, expert spec relayed 8 Dec 2026).
-- Badges are AUTO-EARNED from validated sessions + FIFA stat + weekly streak.
-- Never awarded by voting. Stored permanently once earned (no revoke on decay).
-- Apply manually in the Lovable SQL editor (not auto-applied from GitHub).
SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.user_pillar_badges (
  user_id   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pillar    text NOT NULL CHECK (pillar IN ('iman','leadership','workrate','ikhlas','respect')),
  tier      text NOT NULL CHECK (tier IN ('bronze','silver','gold')),
  earned_at timestamptz NOT NULL DEFAULT now(),
  snapshot  jsonb NOT NULL DEFAULT '{}'::jsonb,
  revoked_at timestamptz,
  PRIMARY KEY (user_id, pillar, tier)
);
ALTER TABLE public.user_pillar_badges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own pillar badges read" ON public.user_pillar_badges;
CREATE POLICY "own pillar badges read" ON public.user_pillar_badges
  FOR SELECT TO authenticated USING (user_id = auth.uid());
-- No INSERT/UPDATE/DELETE policies: only the service role writes.
REVOKE ALL ON public.user_pillar_badges FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.user_pillar_badges FROM authenticated;

-- One row per calendar day (Asia/Kuala_Lumpur) on which the user attended a
-- VALIDATED session. Max 1 counted session per day (anti-farm).
-- Validated = same v2 rule as count_validated_public_sessions: ended, public,
-- non-cancelled, >= 20 min, and any of: >=1 non-host check-in, >=1 non-host
-- member review, >=10 distinct non-host joins. The user must have attended
-- (checked in) as a non-host.
CREATE OR REPLACE FUNCTION public.user_validated_session_days(_user uuid)
RETURNS TABLE(day date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $f$
  SELECT DISTINCT ((s.start_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date) AS day
  FROM public.session_participants me
  JOIN public.sessions s ON s.id = me.session_id
  WHERE me.user_id = _user
    AND me.user_id <> s.host_id
    AND me.status::text = 'attended' AND me.attended_at IS NOT NULL
    AND s.visibility::text = 'public'
    AND s.status::text <> 'cancelled'
    AND s.end_at <= now()
    AND s.end_at >= s.start_at + interval '20 minutes'
    -- Back-dated logging guard: check-in must be within 24h of session end.
    AND me.attended_at <= s.end_at + interval '24 hours'
    AND (
      EXISTS (SELECT 1 FROM public.session_participants p
              WHERE p.session_id = s.id AND p.user_id <> s.host_id
                AND p.status::text = 'attended' AND p.attended_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public.session_reviews r
              WHERE r.session_id = s.id AND r.reviewer_id IS DISTINCT FROM s.host_id
                AND r.reviewer_kind = 'member' AND r.status IN ('pending','visible')
                AND r.deleted_at IS NULL)
      OR (SELECT count(DISTINCT p.user_id) FROM public.session_participants p
          WHERE p.session_id = s.id AND p.user_id <> s.host_id
            AND p.status::text IN ('joined','attended')) >= 10
    );
$f$;
REVOKE ALL ON FUNCTION public.user_validated_session_days(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_validated_session_days(uuid) TO service_role;
