
ALTER TABLE public.achievements
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rarity_pct numeric,
  ADD COLUMN IF NOT EXISTS rarity_tier text,
  ADD COLUMN IF NOT EXISTS rarity_count integer,
  ADD COLUMN IF NOT EXISTS rarity_computed_at timestamptz;

ALTER TABLE public.user_achievements
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS user_achievements_pinned_idx
  ON public.user_achievements(user_id) WHERE pinned;

-- Enforce max 3 pinned per user via a trigger (cheaper + clearer than partial unique with rank).
CREATE OR REPLACE FUNCTION public.enforce_pin_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cnt int;
BEGIN
  IF NEW.pinned IS TRUE THEN
    SELECT count(*) INTO cnt
      FROM public.user_achievements
     WHERE user_id = NEW.user_id AND pinned = true
       AND code <> NEW.code;
    IF cnt >= 3 THEN
      RAISE EXCEPTION 'pin_limit_exceeded' USING HINT = 'Max 3 pinned badges per user';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_achievements_pin_limit ON public.user_achievements;
CREATE TRIGGER user_achievements_pin_limit
  BEFORE INSERT OR UPDATE OF pinned ON public.user_achievements
  FOR EACH ROW EXECUTE FUNCTION public.enforce_pin_limit();

-- Rarity refresh: pct of distinct active users who hold each badge.
CREATE OR REPLACE FUNCTION public.refresh_achievement_rarity()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total_users int;
BEGIN
  -- "Active" = any user that has at least one xp_event ever.
  SELECT count(DISTINCT user_id) INTO total_users FROM public.xp_events;
  IF total_users IS NULL OR total_users < 1 THEN total_users := 1; END IF;

  WITH counts AS (
    SELECT code, count(DISTINCT user_id)::int AS holders
      FROM public.user_achievements
     GROUP BY code
  )
  UPDATE public.achievements a
     SET rarity_count = COALESCE(c.holders, 0),
         rarity_pct = ROUND( (COALESCE(c.holders,0)::numeric / total_users::numeric) * 100, 2),
         rarity_tier = CASE
           WHEN COALESCE(c.holders,0) = 0 THEN 'legendary'
           WHEN (c.holders::numeric / total_users) < 0.05 THEN 'legendary'
           WHEN (c.holders::numeric / total_users) < 0.15 THEN 'rare'
           WHEN (c.holders::numeric / total_users) < 0.40 THEN 'uncommon'
           ELSE 'common'
         END,
         rarity_computed_at = now()
    FROM counts c
   WHERE c.code = a.code;

  -- Badges nobody has yet: still flag as legendary
  UPDATE public.achievements
     SET rarity_count = 0, rarity_pct = 0, rarity_tier = 'legendary',
         rarity_computed_at = now()
   WHERE rarity_computed_at IS NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.refresh_achievement_rarity() TO service_role;

-- Mark the secret badges
UPDATE public.achievements SET is_hidden = true
 WHERE code IN ('sess_night_owl','deen_dawn_breaker');

-- Initial rarity compute
SELECT public.refresh_achievement_rarity();
