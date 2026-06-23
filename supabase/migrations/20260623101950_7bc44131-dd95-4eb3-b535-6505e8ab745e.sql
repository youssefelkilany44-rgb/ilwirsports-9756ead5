-- Part 1: restore profiles column SELECT whitelist for `authenticated`.
-- Previous migration revoked SELECT on the whole table without re-granting the
-- safe subset. Re-grant every non-payout column. Sensitive payout fields
-- remain revoked from anon/authenticated; only service_role / admin paths
-- (which already use supabaseAdmin) may read them.

GRANT SELECT (
  id,
  display_name,
  username,
  avatar_url,
  bio,
  bio_public,
  city,
  display_tier,
  is_public,
  is_verified,
  verified_at,
  verified_by,
  verified_trigger,
  verification_celebrated_at,
  can_organize,
  organizer_approved_at,
  journey_dismissed_at,
  onboarded,
  fit_pref,
  jersey_size,
  payout_bank_verified_at,
  created_at,
  updated_at
) ON public.profiles TO authenticated;

-- Explicit safety: keep sensitive payout columns revoked from anon/authenticated.
REVOKE SELECT (
  payout_bank_account_encrypted,
  payout_bank_name,
  payout_holder_name,
  payout_bank_account_last4
) ON public.profiles FROM anon, authenticated;
