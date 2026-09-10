CREATE TABLE IF NOT EXISTS public.signed_action_consumptions (
  nonce text PRIMARY KEY,
  user_id uuid NOT NULL,
  session_id uuid NOT NULL,
  allowed_action text NOT NULL CHECK (allowed_action IN ('rsvp_yes', 'release_spot')),
  consumed_at timestamptz NOT NULL DEFAULT now(),
  outcome text NOT NULL DEFAULT 'claimed',
  failure_code text,
  failure_detail text,
  completed_at timestamptz
);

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