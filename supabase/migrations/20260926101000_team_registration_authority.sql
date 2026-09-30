BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.league_teams ADD COLUMN IF NOT EXISTS currency text;
-- Legacy rows have no trustworthy currency snapshot. Do not guess one from
-- today's mutable season. Checkout will require review for those rows.
REVOKE INSERT, DELETE ON public.league_teams FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_league_team_registration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE s public.league_seasons%ROWTYPE; n integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Owner decision 2026-09-30: captain transfer is ALLOWED, but only through
    -- the service path (transferCaptain server fn checks roster-manager and
    -- that the new captain is rostered). Clients can never re-point it.
    IF NEW.captain_user_id IS DISTINCT FROM OLD.captain_user_id THEN
      IF auth.role() IS DISTINCT FROM 'service_role'
         OR NEW.captain_user_id IS NULL
         OR NOT EXISTS (SELECT 1 FROM public.league_team_players p
                         WHERE p.team_id = OLD.id AND p.user_id = NEW.captain_user_id) THEN
        RAISE EXCEPTION 'league_team_price_snapshot_immutable' USING ERRCODE = '42501';
      END IF;
      -- Keep the paid-entry binding on the team's captain so currency/entry
      -- checks keep matching after the transfer.
      UPDATE public.order_entitlements e
         SET user_id = NEW.captain_user_id
       WHERE e.kind = 'league_entry' AND e.target_id = OLD.id
         AND e.user_id = OLD.captain_user_id;
    END IF;
    IF NEW.season_id IS DISTINCT FROM OLD.season_id
       OR NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
       OR NEW.discount_pct IS DISTINCT FROM OLD.discount_pct
       OR NEW.discount_source_tier IS DISTINCT FROM OLD.discount_source_tier THEN
      RAISE EXCEPTION 'league_team_price_snapshot_immutable' USING ERRCODE = '42501';
    END IF;
    IF NEW.currency IS DISTINCT FROM OLD.currency AND NOT (
      OLD.currency IS NULL AND auth.role() = 'service_role'
      AND EXISTS (SELECT 1 FROM public.order_entitlements e WHERE e.kind = 'league_entry'
        AND e.target_id = OLD.id AND e.user_id = OLD.captain_user_id
        AND e.amount_cents = OLD.amount_cents AND e.currency = NEW.currency)
      AND NOT EXISTS (SELECT 1 FROM public.order_entitlements e WHERE e.kind = 'league_entry'
        AND e.target_id = OLD.id AND (e.currency IS DISTINCT FROM NEW.currency
          OR e.amount_cents IS DISTINCT FROM OLD.amount_cents OR e.user_id IS DISTINCT FROM OLD.captain_user_id))
    ) THEN RAISE EXCEPTION 'league_team_price_snapshot_immutable' USING ERRCODE = '42501'; END IF;
    IF auth.role() IS DISTINCT FROM 'service_role' AND (
       NEW.featured IS DISTINCT FROM OLD.featured
       OR NEW.club_id IS DISTINCT FROM OLD.club_id
       OR ((NEW.approved_by IS DISTINCT FROM OLD.approved_by
         OR NEW.approved_at IS DISTINCT FROM OLD.approved_at)
         AND NOT (OLD.status = 'pending_payment' AND NEW.status = 'confirmed'
           AND OLD.amount_cents = 0 AND NEW.approved_by = auth.uid()
           AND NEW.approved_at IS NOT NULL))
    ) THEN
      RAISE EXCEPTION 'league_team_protected_fields' USING ERRCODE = '42501';
    END IF;
    IF auth.role() IS DISTINCT FROM 'service_role' AND (
       NEW.payment_ref IS DISTINCT FROM OLD.payment_ref
       OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
       OR (NEW.status = 'confirmed' AND OLD.status <> 'confirmed' AND OLD.amount_cents > 0)
       OR (OLD.status = 'confirmed' AND OLD.amount_cents > 0
         AND NEW.status IS DISTINCT FROM OLD.status)
    ) THEN
      RAISE EXCEPTION 'league_team_payment_authority_required' USING ERRCODE = '42501';
    END IF;
    IF OLD.status = 'withdrawn' AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'league_team_withdrawal_is_terminal';
    END IF;
    RETURN NEW;
  END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'league_team_server_registration_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.league_seasons WHERE id = NEW.season_id FOR UPDATE;
  IF NOT FOUND OR s.status::text <> 'open' THEN RAISE EXCEPTION 'Registration closed'; END IF;
  SELECT count(*) INTO n FROM public.league_teams
    WHERE season_id = NEW.season_id AND status <> 'withdrawn';
  IF s.max_teams > 0 AND n >= s.max_teams THEN RAISE EXCEPTION 'season_full'; END IF;
  IF NEW.discount_pct NOT IN (0, 10, 25) OR NEW.discount_pct IS NULL
     OR NEW.amount_cents IS DISTINCT FROM round(s.entry_fee_cents::numeric * (100 - NEW.discount_pct) / 100)::integer
     OR NEW.amount_cents < 0 THEN RAISE EXCEPTION 'league_team_price_changed'; END IF;
  NEW.currency := s.currency;
  NEW.status := CASE WHEN NEW.amount_cents = 0 THEN 'confirmed' ELSE 'pending_payment' END;
  NEW.payment_method := CASE WHEN NEW.amount_cents = 0 THEN 'free' ELSE 'hitpay' END;
  NEW.payment_ref := NULL;
  NEW.approved_by := CASE WHEN NEW.amount_cents = 0 THEN NEW.captain_user_id ELSE NULL END;
  NEW.approved_at := CASE WHEN NEW.amount_cents = 0 THEN now() ELSE NULL END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_league_team_registration() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_league_team_registration BEFORE INSERT OR UPDATE ON public.league_teams
FOR EACH ROW EXECUTE FUNCTION public.guard_league_team_registration();

-- Only the authenticated server handler supplies tier/roster decisions. Its
-- service credential is never exposed to clients. Trigger rechecks price and
-- capacity under the season lock, including the existing club-entry path.
CREATE OR REPLACE FUNCTION public.register_league_team(_team jsonb, _players uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t public.league_teams%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501'; END IF;
  IF coalesce(cardinality(_players), 0) = 0
     OR NOT ((_team->>'captain_user_id')::uuid = ANY(_players))
     OR array_position(_players, NULL) IS NOT NULL THEN RAISE EXCEPTION 'roster_required'; END IF;
  INSERT INTO public.league_teams(season_id, name, club_id, captain_user_id,
    amount_cents, discount_pct, discount_source_tier, featured)
  VALUES ((_team->>'season_id')::uuid, _team->>'name', (_team->>'club_id')::uuid,
    (_team->>'captain_user_id')::uuid, (_team->>'amount_cents')::integer,
    (_team->>'discount_pct')::integer, _team->>'discount_source_tier',
    coalesce((_team->>'featured')::boolean, false)) RETURNING * INTO t;
  INSERT INTO public.league_team_players(team_id, user_id, added_by)
    SELECT t.id, player, t.captain_user_id FROM unnest(_players) player;
  RETURN to_jsonb(t);
END $$;
REVOKE ALL ON FUNCTION public.register_league_team(jsonb, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_league_team(jsonb, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.bind_legacy_team_currency(_team_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t public.league_teams%ROWTYPE; c text;
BEGIN
  SELECT * INTO t FROM public.league_teams WHERE id = _team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'team_missing'; END IF;
  IF t.currency IS NOT NULL THEN RETURN t.currency; END IF;
  SELECT min(e.currency) INTO c FROM public.order_entitlements e
    WHERE e.kind = 'league_entry' AND e.target_id = t.id
    HAVING count(DISTINCT e.currency) = 1
       AND bool_and(e.user_id = t.captain_user_id AND e.amount_cents = t.amount_cents);
  IF c IS NULL THEN RAISE EXCEPTION 'entry_price_snapshot_requires_review'; END IF;
  UPDATE public.league_teams SET currency = c WHERE id = t.id;
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.bind_legacy_team_currency(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bind_legacy_team_currency(uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
