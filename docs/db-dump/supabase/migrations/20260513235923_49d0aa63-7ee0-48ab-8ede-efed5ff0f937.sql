-- Tighten EXECUTE on payment-related SECURITY DEFINER functions
-- to satisfy linter findings 0028 (anon) for the Stage 1 rollout.
-- These remain callable by signed-in users (warning 0029 is by-design,
-- since each function self-checks authorization internally).

REVOKE ALL ON FUNCTION public.claim_receipt_ocr(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_receipt_ocr(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.log_verification_event(uuid, uuid, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_verification_event(uuid, uuid, text, text, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.verification_stats(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verification_stats(timestamptz) TO authenticated;
