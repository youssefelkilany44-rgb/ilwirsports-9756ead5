-- Restrict public reads of public.profiles via column-level grants.
-- Critical finding: payout_bank_* columns were publicly readable.

REVOKE SELECT ON public.profiles FROM anon;
REVOKE SELECT ON public.profiles FROM authenticated;

-- Anon: minimal public-card columns only
GRANT SELECT (
  id, username, display_name, avatar_url, bio, bio_public, city,
  jersey_size, fit_pref, display_tier, is_public, is_verified
) ON public.profiles TO anon;

-- Authenticated: everything EXCEPT payout/bank columns.
-- Self-reads of payout details go through server functions using the admin client.
GRANT SELECT (
  id, username, display_name, avatar_url, bio, onboarded,
  created_at, updated_at, is_public, city, bio_public,
  jersey_size, fit_pref, display_tier, can_organize,
  organizer_approved_at, is_verified, verified_at, verified_by,
  verified_trigger, verification_celebrated_at, journey_dismissed_at
) ON public.profiles TO authenticated;

-- Service role keeps full access for admin/server-side operations
GRANT ALL ON public.profiles TO service_role;