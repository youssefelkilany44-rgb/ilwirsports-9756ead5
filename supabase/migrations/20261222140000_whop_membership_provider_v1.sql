-- Whop as a second membership provider, alongside HitPay.
-- Additive only: no existing HitPay row, function or policy is changed.
-- Owner must apply this in the Supabase SQL editor; it is NOT applied by the agent.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'membership_provider' AND e.enumlabel = 'whop'
  ) THEN
    ALTER TYPE public.membership_provider ADD VALUE 'whop';
  END IF;
END $$;

-- Why no partial unique index on memberships (user_id, tier) WHERE provider='whop':
-- the live table already carries a table-level UNIQUE (user_id, tier), so a second
-- row for the same user and tier cannot exist whatever the provider. A partial index
-- would add nothing. The handler instead reads the row first and refuses (409) when
-- it belongs to another provider, so a HitPay membership is never converted in place.
--
-- One row per Whop membership we have linked to a Supabase user.
-- This is the idempotency anchor: a replayed webhook can only ever update one row.
CREATE TABLE IF NOT EXISTS public.membership_whop_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tier public.membership_tier NOT NULL,
  whop_membership_id text NOT NULL,
  whop_payment_id text,
  whop_plan_id text,
  whop_user_id text,
  status text NOT NULL DEFAULT 'active',
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  raw jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (whop_membership_id),
  -- One link row per user and tier: a cancel-and-resubscribe replaces the row
  -- instead of leaving a second one that a renewal could attach to by accident.
  UNIQUE (user_id, tier)
);

CREATE INDEX IF NOT EXISTS membership_whop_links_user_idx
  ON public.membership_whop_links (user_id, tier, status);

CREATE UNIQUE INDEX IF NOT EXISTS membership_whop_links_payment_uq
  ON public.membership_whop_links (whop_payment_id)
  WHERE whop_payment_id IS NOT NULL;

GRANT ALL ON public.membership_whop_links TO service_role;
ALTER TABLE public.membership_whop_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whop links own read" ON public.membership_whop_links;
CREATE POLICY "whop links own read"
  ON public.membership_whop_links
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Whop memberships are written by the webhook only. Nothing client-side may insert.
REVOKE INSERT, UPDATE, DELETE ON public.membership_whop_links FROM anon, authenticated;
