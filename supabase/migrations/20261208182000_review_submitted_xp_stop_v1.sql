-- Stop the +10 review_submitted XP award (owner directive 8 Dec 2026: reviews
-- earn 0 XP; the +40 comes via review auto-attendance under A89, unchanged).
-- Historical xp_events rows are preserved; only future awards stop.
SET lock_timeout = '8s';
DROP TRIGGER IF EXISTS session_review_award_xp ON public.session_reviews;
CREATE OR REPLACE FUNCTION public.xp_on_session_review_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- Reviews no longer mint XP on submission (owner rule 8 Dec 2026).
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.xp_on_session_review_created() FROM PUBLIC, anon, authenticated;
