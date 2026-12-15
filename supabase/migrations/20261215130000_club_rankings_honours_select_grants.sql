-- The club page's Rankings and Honours sections could not load for anyone.
--
-- Both reads returned 42501 "permission denied for table club_rankings" /
-- "club_honours" for the authenticated role, because neither table carries a
-- SELECT grant. The page rendered that as "Couldn't load this section" with a
-- RETRY button that could never succeed, on a real club, for a plain visitor.
--
-- Row visibility stays exactly where it is: these grants let the role reach the
-- table, and RLS still decides which rows it sees.
GRANT SELECT ON public.club_rankings TO authenticated;
GRANT SELECT ON public.club_honours TO authenticated;
