-- Validation AND-rule (owner directive 8 Dec 2026): a session is VALIDATED only
-- when BOTH (a) at least one non-host attendee checked in (QR scan, 6-letter
-- code, backup code, or member ID - anything that sets attended_at) AND
-- (b) at least one non-host member submitted a session review (visible or
-- pending, not deleted). The host can never validate a session alone.
-- Anti-farm: sessions shorter than 20 minutes cannot validate.
-- Previously this was an OR over (attendee, review-claim), which let a bare
-- review (no real check-in) validate a session.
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
    -- (a) at least one genuine non-host check-in
    AND EXISTS (
      SELECT 1
      FROM public.session_participants p
      WHERE p.session_id = s.id AND p.user_id <> s.host_id
        AND p.status::text = 'attended' AND p.attended_at IS NOT NULL
    )
    -- (b) at least one non-host member review (visible or pending)
    AND EXISTS (
      SELECT 1
      FROM public.session_reviews r
      WHERE r.session_id = s.id
        AND r.reviewer_id IS DISTINCT FROM s.host_id
        AND r.reviewer_kind = 'member'
        AND r.status IN ('pending', 'visible')
        AND r.deleted_at IS NULL
    );
$validated$;
REVOKE ALL ON FUNCTION public.count_validated_public_sessions(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_validated_public_sessions(text)
  TO service_role;
COMMENT ON FUNCTION public.count_validated_public_sessions(text) IS
  'Validated = ended, public, non-cancelled, >=20 min, >=1 non-host check-in AND >=1 non-host member review. Owner AND-rule 8 Dec 2026 (v2). Service-only aggregate for Home and /play.';
