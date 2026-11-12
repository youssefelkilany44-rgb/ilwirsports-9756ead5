-- Spec 036 Golden Week review-attendance bonus parity (2026-11-12).
-- Read-only service-only regional award eligibility; never stamps QR proof,
-- changes attendance/XP events, or leaks reviewer identities to clients.
SET lock_timeout = '8s';
CREATE OR REPLACE FUNCTION public.golden_session_eligible_attendees(_session_ids uuid[])
RETURNS TABLE(session_id uuid, user_id uuid, attendance_source text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $golden$
WITH selected AS (
  SELECT s.id, s.host_id
  FROM public.sessions s
  WHERE cardinality(_session_ids) BETWEEN 1 AND 200
    AND s.id = ANY(_session_ids)
    AND s.is_golden IS TRUE
    AND s.status::text <> 'cancelled'
    AND COALESCE(s.end_at,s.start_at + interval '6 hours') <= now()
), candidates AS (
  SELECT s.id AS session_id,p.user_id,'qr'::text AS attendance_source
  FROM selected s JOIN public.session_participants p ON p.session_id=s.id
  WHERE p.status::text='attended' AND p.user_id<>s.host_id
  UNION ALL
  SELECT s.id AS session_id,p.user_id,'review'::text AS attendance_source
  FROM selected s JOIN public.session_attendance_claims c ON c.session_id=s.id
  JOIN public.session_reviews r ON r.id=c.review_id
    AND r.session_id=c.session_id AND r.reviewer_id=c.user_id
  JOIN public.session_participants p ON p.session_id=c.session_id
    AND p.user_id=c.user_id
  WHERE p.user_id<>s.host_id AND p.status::text='joined'
    AND p.attended_at IS NULL AND c.source='review'
    AND r.reviewer_kind='member' AND r.status IN ('pending','visible')
    AND r.deleted_at IS NULL
)
SELECT DISTINCT ON (c.session_id,c.user_id)
  c.session_id,c.user_id,c.attendance_source
FROM candidates c
ORDER BY c.session_id,c.user_id,
         CASE WHEN c.attendance_source='qr' THEN 0 ELSE 1 END;
$golden$;
REVOKE ALL ON FUNCTION public.golden_session_eligible_attendees(uuid[])
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.golden_session_eligible_attendees(uuid[])
  TO service_role;
COMMENT ON FUNCTION public.golden_session_eligible_attendees(uuid[]) IS
  'Service-only Golden Week award eligibility: non-host QR attendees or genuinely joined non-host players with eligible review-attested attendance; unique player/session.';
