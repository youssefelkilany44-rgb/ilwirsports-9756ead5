-- BUG 3: Data API GRANTs for products + tournament_matches.
-- Home store carousel and MVPs counter were failing with "permission denied"
-- because the `authenticated` role had no table-level SELECT even though RLS
-- policies already scope the visible rows. This mirrors the earlier grant
-- pass for clubs / sessions / tournaments / sponsors / whatsapp_groups.

GRANT SELECT ON TABLE public.products TO anon;
GRANT SELECT ON TABLE public.products TO authenticated;
GRANT ALL    ON TABLE public.products TO service_role;

GRANT SELECT ON TABLE public.tournament_matches TO anon;
GRANT SELECT ON TABLE public.tournament_matches TO authenticated;
GRANT ALL    ON TABLE public.tournament_matches TO service_role;