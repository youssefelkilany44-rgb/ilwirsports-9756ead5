begin;

-- qualifier_rules: read only by the season organizer or platform admins
-- (the only reader is the organizer-gated closeLeagueSeason server function).
DROP POLICY IF EXISTS "qualifier_rules readable by signed in" ON public.qualifier_rules;
CREATE POLICY "qualifier_rules organizer reads"
  ON public.qualifier_rules FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM league_seasons s
    JOIN leagues l ON l.id = s.league_id
    WHERE s.id = qualifier_rules.season_id
      AND (l.organizer_id = auth.uid() OR has_role(auth.uid(), 'admin'::app_role))
  ));

-- store_settings: single-row storefront config; app reads go through the
-- server admin client, so direct table reads are admin-only.
DROP POLICY IF EXISTS "store_settings read public" ON public.store_settings;
CREATE POLICY "store_settings admin read"
  ON public.store_settings FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
REVOKE SELECT ON public.store_settings FROM anon;

commit;