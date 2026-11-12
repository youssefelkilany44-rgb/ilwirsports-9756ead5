-- Spec 036 A90: one aggregate truth for Home and /play validated-session proof.
-- Service-only, read-only. A validated session is ended, public, non-cancelled
-- and has at least one genuine non-host attendee, via QR or eligible member review.
-- QA title exclusion takes the shared JS/PostgreSQL regex at invocation time
-- so this function cannot drift from SESSION_QA_POSTGRES_PATTERN.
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
    AND s.title !~ _qa_regex
    AND (
      EXISTS (
        SELECT 1
        FROM public.session_participants p
        WHERE p.session_id = s.id AND p.user_id <> s.host_id
          AND p.status::text = 'attended' AND p.attended_at IS NOT NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.session_attendance_claims c
        JOIN public.session_reviews r
          ON r.id = c.review_id AND r.session_id = c.session_id
          AND r.reviewer_id = c.user_id
        JOIN public.session_participants p
          ON p.session_id = c.session_id AND p.user_id = c.user_id
        WHERE c.session_id = s.id AND c.user_id <> s.host_id
          AND c.source = 'review' AND p.status::text = 'joined'
          AND p.attended_at IS NULL
          AND r.reviewer_kind = 'member'
          AND r.status IN ('pending', 'visible') AND r.deleted_at IS NULL
      )
    );
$validated$;
REVOKE ALL ON FUNCTION public.count_validated_public_sessions(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_validated_public_sessions(text)
  TO service_role;
COMMENT ON FUNCTION public.count_validated_public_sessions(text) IS
  'Public non-QA ended sessions with genuine non-host QR or joined-member-review attendance; service-only aggregate for Home and /play.';
