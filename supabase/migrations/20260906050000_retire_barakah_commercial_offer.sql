-- Migration: 20260906050000_retire_barakah_commercial_offer.sql
--
-- Owner decision, 2026-09-06: Barakah is retired as a COMMERCIAL and
-- MEMBERSHIP promise. It stays as a spiritual surface - Barakah mode, the
-- ambience backdrop, the Deen pillar, the prayer-break session filter are all
-- untouched. What is removed is the money pledge.
--
-- WHY THIS IS THE RIGHT SHAPE
--
-- A donation attached to a purchase is a commitment to a third party. The app
-- had no mechanism to honour, reconcile or report on one: `barakahFund` sat in
-- UNBUILT_PERKS while the Elite page said "10% of your fees fund free sessions
-- for others" and promised a live giving counter that did not exist, and the
-- only implementation was an append to `barakah_fund_ledger` written by an
-- insert whose errors were discarded with `.then(() => {}, () => {})`. Nothing
-- ever paid out.
--
-- DELIBERATELY NOT DESTRUCTIVE
--
-- No table is dropped, no column removed, no historical row deleted. Orders
-- that recorded a contribution keep it, and the ledger keeps its history, so
-- the record of what was promised survives for anyone who has to answer for
-- it later. This migration only stops the programme being ACTIVE, and code
-- (computeGwpState) independently treats the reward type as inactive - so a
-- row re-enabled by hand in the dashboard still renders nothing. Two locks,
-- because one of them is a database row an operator can flip in five seconds.

-- ---------------------------------------------------------------------------
-- 1) READ-ONLY. What is live right now, before anything changes.
-- ---------------------------------------------------------------------------
SELECT id, title, reward_type, active, threshold_cents, barakah_amount_cents, updated_at
FROM public.store_gwp_offers
WHERE reward_type = 'barakah'
ORDER BY updated_at DESC;

-- ---------------------------------------------------------------------------
-- 2) Deactivate every Barakah gift-with-purchase offer.
--    Idempotent: re-running touches nothing once they are all inactive.
-- ---------------------------------------------------------------------------
UPDATE public.store_gwp_offers
SET active = false,
    updated_at = now()
WHERE reward_type = 'barakah'
  AND active IS TRUE;

-- ---------------------------------------------------------------------------
-- 3) Make it stick. A CHECK constraint is the difference between "we turned it
--    off" and "it cannot be turned back on by accident". NOT VALID so existing
--    inactive rows are accepted as-is and no history has to be rewritten;
--    the constraint still applies to every future INSERT and UPDATE.
-- ---------------------------------------------------------------------------
ALTER TABLE public.store_gwp_offers
  DROP CONSTRAINT IF EXISTS store_gwp_offers_no_active_barakah;

ALTER TABLE public.store_gwp_offers
  ADD CONSTRAINT store_gwp_offers_no_active_barakah
  CHECK (NOT (active IS TRUE AND reward_type = 'barakah'))
  NOT VALID;

-- ---------------------------------------------------------------------------
-- 4) VERIFY. Both must be true.
-- ---------------------------------------------------------------------------
SELECT
  NOT EXISTS (
    SELECT 1 FROM public.store_gwp_offers
    WHERE reward_type = 'barakah' AND active IS TRUE
  ) AS no_active_barakah_offer,
  EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_gwp_offers_no_active_barakah'
  ) AS reactivation_is_blocked;
