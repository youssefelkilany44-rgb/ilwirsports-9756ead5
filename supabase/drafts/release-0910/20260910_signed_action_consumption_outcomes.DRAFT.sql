-- NOT_APPLIED: owner review and staged PostgreSQL apply required.
-- Depends on 20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql.
BEGIN;

ALTER TABLE public.signed_action_consumptions
  ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'claimed',
  ADD COLUMN IF NOT EXISTS failure_code text,
  ADD COLUMN IF NOT EXISTS failure_detail text,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.signed_action_consumptions
  DROP CONSTRAINT IF EXISTS signed_action_consumptions_outcome_check;
ALTER TABLE public.signed_action_consumptions
  ADD CONSTRAINT signed_action_consumptions_outcome_check
  CHECK (outcome IN ('claimed', 'completed', 'failed'));

ALTER TABLE public.signed_action_consumptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.signed_action_consumptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.signed_action_consumptions TO service_role;

CREATE INDEX IF NOT EXISTS signed_action_consumptions_outcome_idx
  ON public.signed_action_consumptions (outcome, consumed_at);

COMMIT;
