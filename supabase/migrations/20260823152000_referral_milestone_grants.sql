-- Referral milestone integrity: make the referrer-ladder grant race-proof.
--
-- Bug: redeemReferral granted a milestone by reading count(*) of referral_events
-- for the referrer, then calling grant_membership_days — which STACKS days and is
-- not idempotent on its _ref. Two referees redeeming for the SAME referrer at the
-- same instant can both read the same count and both grant the same milestone
-- (double-grant), or the count can jump a boundary so a milestone is never paid
-- (skip). grant_membership_days conflicts on (user_id, tier) and extends the
-- period, so nothing downstream deduped it.
--
-- Fix: a dedicated claim ledger with PK (referrer_id, milestone). The app claims
-- each reached milestone via INSERT ... ON CONFLICT DO NOTHING and grants ONLY
-- when the claim row was newly inserted — atomic, so exactly one grant per
-- (referrer, milestone) ever, regardless of concurrency. Granting every reached-
-- but-unclaimed milestone also backfills any a prior race skipped.

CREATE TABLE IF NOT EXISTS public.referral_milestone_grants (
  referrer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  milestone integer NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (referrer_id, milestone)
);

ALTER TABLE public.referral_milestone_grants ENABLE ROW LEVEL SECURITY;

-- Writes happen only through the SECURITY DEFINER / service_role redemption path
-- (supabaseAdmin bypasses RLS). A referrer may read their own claim ledger.
DROP POLICY IF EXISTS "referral_milestone_grants owner read" ON public.referral_milestone_grants;
CREATE POLICY "referral_milestone_grants owner read"
  ON public.referral_milestone_grants FOR SELECT TO authenticated
  USING (referrer_id = auth.uid());

REVOKE ALL ON TABLE public.referral_milestone_grants FROM anon;
GRANT SELECT ON TABLE public.referral_milestone_grants TO authenticated;
GRANT ALL ON TABLE public.referral_milestone_grants TO service_role;

NOTIFY pgrst, 'reload schema';
