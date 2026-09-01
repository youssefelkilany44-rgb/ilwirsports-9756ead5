-- Migration N7: Club Verified Column & Verification Audit Trail
-- Tasks: 004/T120
-- PURPOSE:  clubs.verified flag (N7) + club_verification_audit trail.
-- ROLLBACK: ALTER TABLE public.clubs DROP COLUMN IF EXISTS verified; DROP TABLE IF EXISTS public.club_verification_audit;
-- VERIFY:   SELECT to_regclass('public.club_verification_audit');

ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.club_verification_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  granted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ NULL,
  reason TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_club_verification_audit_club ON public.club_verification_audit (club_id, granted_at DESC);

ALTER TABLE public.club_verification_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read club verification audit" ON public.club_verification_audit;
CREATE POLICY "Public read club verification audit"
  ON public.club_verification_audit FOR SELECT
  USING (true);

REVOKE INSERT, UPDATE, DELETE ON TABLE public.club_verification_audit FROM anon, authenticated;
