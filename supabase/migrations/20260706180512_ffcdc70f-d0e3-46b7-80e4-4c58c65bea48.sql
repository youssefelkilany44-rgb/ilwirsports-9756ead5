GRANT SELECT ON public.products TO authenticated;
GRANT SELECT ON public.tournament_matches TO authenticated;
GRANT SELECT ON public.products TO anon;
GRANT SELECT ON public.tournament_matches TO anon;
GRANT ALL ON public.products TO service_role;
GRANT ALL ON public.tournament_matches TO service_role;