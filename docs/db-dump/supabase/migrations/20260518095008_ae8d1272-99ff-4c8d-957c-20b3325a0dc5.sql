-- Fix community_builder_stats view: authenticated callers cannot SELECT
-- from auth.users (security_invoker = true respects caller's privileges),
-- which caused "permission denied for table users" wherever this view was
-- queried. Rebuild it against public.profiles, which has a 1:1 row per
-- user (populated by the new-user trigger) and is already readable.

DROP VIEW IF EXISTS public.community_builder_stats;

CREATE VIEW public.community_builder_stats
WITH (security_invoker = true)
AS
SELECT
  p.id AS user_id,
  COALESCE(s.shares_count, 0)    AS shares_count,
  COALESCE(r.referrals_count, 0) AS referrals_count,
  1 + (COALESCE(r.referrals_count, 0) / 3) AS builder_level
FROM public.profiles p
LEFT JOIN (
  SELECT sharer_user_id, count(*)::int AS shares_count
  FROM public.player_shares
  GROUP BY sharer_user_id
) s ON s.sharer_user_id = p.id
LEFT JOIN (
  SELECT sharer_user_id, count(*)::int AS referrals_count
  FROM public.share_referral_joins
  GROUP BY sharer_user_id
) r ON r.sharer_user_id = p.id;

GRANT SELECT ON public.community_builder_stats TO authenticated;