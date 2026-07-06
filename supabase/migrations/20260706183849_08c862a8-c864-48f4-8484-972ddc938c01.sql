-- Grant anon SELECT on public-readable tables whose RLS already includes a
-- public/anon policy, but where the base table GRANT was missing. Both
-- tables have permissive SELECT policies for the `public` role, so RLS
-- continues to scope visible rows exactly as before — this only unblocks
-- PostgREST's Data-API base-table check for anonymous callers.

GRANT SELECT ON public.leagues TO anon;
GRANT SELECT ON public.reserved_slugs TO anon;