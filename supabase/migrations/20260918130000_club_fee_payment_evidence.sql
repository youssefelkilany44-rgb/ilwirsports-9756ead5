-- =============================================================================
-- 20260918130000_club_fee_payment_evidence.sql — snapshot columns for the
-- canonical club-fee HitPay rail (P1, §7).
-- =============================================================================
--
-- submitClubMembershipPayment accepted a client-supplied paymentRef for
-- HitPay without ever creating a provider transaction. The canonical rail
-- (server-created HitPay payment request → provider verification → activate)
-- needs somewhere to persist the server-resolved amount and the provider's
-- payment URL. These nullable columns change no existing behavior; the
-- DuitNow manual rail keeps using payment_ref as its receipt artifact.
-- =============================================================================

ALTER TABLE public.club_memberships
  ADD COLUMN IF NOT EXISTS amount_cents integer NULL,
  ADD COLUMN IF NOT EXISTS currency text NULL DEFAULT 'MYR',
  ADD COLUMN IF NOT EXISTS payment_url text NULL;
