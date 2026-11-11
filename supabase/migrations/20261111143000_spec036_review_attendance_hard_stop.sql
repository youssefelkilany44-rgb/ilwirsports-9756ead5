-- Spec036 P0: stop feedback from creating attendance claims or attendance XP.
-- Production installed triggers call this routine on insert/status changes.
-- Existing QR/host attendance authority and historical ledger rows are untouched.
-- Forward-only; validate pg_proc and grants before applying.
SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.apply_review_attendance(p_review_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN jsonb_build_object(
    'claimed', false,
    'xp_granted', false,
    'reason', 'separate_attendance_proof_required'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_review_attendance(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_review_attendance(uuid) TO service_role;

-- Verification (read-only):
-- SELECT pg_get_functiondef('public.apply_review_attendance(uuid)'::regprocedure);
-- SELECT public.apply_review_attendance('00000000-0000-0000-0000-000000000000'::uuid);
-- Note: older 20261109110000_spec036_review_feedback_safety.sql remains
-- unapplied. Its unrelated eligibility and guest-claim changes are NOT
-- authorized by this narrow fix; audit it independently before running it.
