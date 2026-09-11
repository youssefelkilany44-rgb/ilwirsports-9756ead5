-- Close the two selected scanner findings without changing unrelated access rules.

-- Payment scan analytics are authoritative fraud/payment evidence. Browser clients
-- must not be able to create arbitrary rows; the existing authenticated server
-- function writes through service_role after validating its input.
DROP POLICY IF EXISTS "auth insert scan analytics" ON public.payment_scan_analytics;
REVOKE INSERT ON TABLE public.payment_scan_analytics FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.payment_scan_analytics TO service_role;

-- RLS is row-scoped, so explicitly constrain Data API reads to non-sensitive
-- profile columns. Owner-only sensitive reads continue through the existing
-- get_my_profile_sensitive_fields/get_my_phone/get_my_payout_fields functions.
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

GRANT SELECT (
  id,
  username,
  display_name,
  avatar_url,
  bio,
  bio_public,
  city,
  is_public,
  is_verified,
  verified_at,
  verification_celebrated_at,
  display_tier,
  can_organize,
  organizer_approved_at,
  onboarded,
  onboarded_at,
  journey_dismissed_at,
  jersey_size,
  fit_pref,
  created_at,
  updated_at
) ON TABLE public.profiles TO anon, authenticated;

GRANT ALL ON TABLE public.profiles TO service_role;