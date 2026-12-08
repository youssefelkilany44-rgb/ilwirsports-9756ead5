-- Validation rule v2 (owner directive 8 Dec 2026, supersedes the earlier AND
-- ruling): a session is VALIDATED when ANY of these holds -
--   (a) at least one non-host attendee checked in (QR/code/backup/member ID);
--   (b) at least one non-host MEMBER review (visible or pending, not deleted);
--       the host's own review never counts;
--   (c) at least 10 distinct non-host joined/attended participants.
-- Anti-farm: sessions shorter than 20 minutes cannot validate (expert spec).
-- The v1 OR over (attendee, review-claim) missed the 10+ joins leg and
-- required the review to come via an attendance claim; v2 counts any genuine
-- non-host member review.
-- Single aggregate definition for Home and /play (spec 036 A90, v2).
SET lock_timeout = '8s';
CREATE OR REPLACE FUNCTION public.count_validated_public_sessions(_qa_regex text)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $validated$
  SELECT count(*)::bigint
  FROM public.sessions s
  WHERE s.visibility::text = 'public'
    AND s.status::text <> 'cancelled'
    AND s.end_at <= now()
    -- Anti-farm: sessions under 20 minutes cannot validate.
    AND s.end_at >= s.start_at + interval '20 minutes'
    AND s.title !~ _qa_regex
    AND (
      -- (a) at least one genuine non-host check-in
      EXISTS (
        SELECT 1
        FROM public.session_participants p
        WHERE p.session_id = s.id AND p.user_id <> s.host_id
          AND p.status::text = 'attended' AND p.attended_at IS NOT NULL
      )
      -- (b) at least one non-host member review (host's own review never counts)
      OR EXISTS (
        SELECT 1
        FROM public.session_reviews r
        WHERE r.session_id = s.id
          AND r.reviewer_id IS DISTINCT FROM s.host_id
          AND r.reviewer_kind = 'member'
          AND r.status IN ('pending', 'visible')
          AND r.deleted_at IS NULL
      )
      -- (c) 10+ distinct non-host joins
      OR (
        SELECT count(DISTINCT p.user_id)
        FROM public.session_participants p
        WHERE p.session_id = s.id AND p.user_id <> s.host_id
          AND p.status::text IN ('joined', 'attended')
      ) >= 10
    );
$validated$;
REVOKE ALL ON FUNCTION public.count_validated_public_sessions(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_validated_public_sessions(text)
  TO service_role;
COMMENT ON FUNCTION public.count_validated_public_sessions(text) IS
  'Validated = ended, public, non-cancelled, >=20 min, AND any of: >=1 non-host check-in, >=1 non-host member review, >=10 distinct non-host joins. Owner OR-rule v2, 8 Dec 2026. Service-only aggregate for Home and /play.';
