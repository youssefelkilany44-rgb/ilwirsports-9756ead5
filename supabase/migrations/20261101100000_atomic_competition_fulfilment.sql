-- Replace claim-before-effect with one service-only transaction. Existing
-- fulfilled bindings may be repaired only against the same paid evidence.
SET lock_timeout = '8s';

-- Allow the effect to precede the binding transition inside the transaction.
-- A pending binding alone is never enough to insert a paid Flex entry.
CREATE OR REPLACE FUNCTION public.guard_flex_player_registration_open()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
  v_league_status text; v_league_hidden boolean;
  v_season_status text; v_season_hidden boolean;
  v_registration_open boolean; v_entry_fee integer; v_paid_binding boolean;
BEGIN
  SELECT l.status::text, l.is_hidden, s.status::text, s.is_hidden,
         s.registration_open, s.entry_fee_cents
    INTO v_league_status, v_league_hidden, v_season_status, v_season_hidden,
         v_registration_open, v_entry_fee
    FROM public.league_seasons s JOIN public.leagues l ON l.id = s.league_id
   WHERE s.id = NEW.season_id FOR SHARE OF l, s;
  IF NOT FOUND THEN RAISE EXCEPTION 'season_not_found' USING ERRCODE = '23503'; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.order_entitlements e
    JOIN public.orders o ON o.id = e.order_id
    JOIN public.payments p ON p.order_id = o.id
    WHERE e.kind = 'flex_entry' AND e.target_id = NEW.season_id
      AND e.competition_season_id = NEW.season_id AND e.user_id = NEW.user_id
      AND e.state IN ('pending', 'fulfilled') AND o.status::text = 'paid'
      AND o.user_id = e.user_id AND o.total_cents = e.amount_cents AND e.amount_cents > 0
      AND upper(o.currency) = upper(e.currency)
      AND p.status::text = 'succeeded' AND p.provider::text IN ('hitpay','duitnow','whatsapp')
      AND p.user_id = e.user_id AND p.amount_cents = e.amount_cents
      AND upper(p.currency) = upper(e.currency) AND nullif(btrim(p.provider_ref), '') IS NOT NULL
  ) INTO v_paid_binding;
  IF auth.role() = 'service_role' AND v_paid_binding THEN
    RETURN NEW;
  END IF;
  IF v_entry_fee > 0 THEN
    RAISE EXCEPTION 'FLEX_ENTRY_PAYMENT_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF auth.role() IS NULL OR auth.role() NOT IN ('authenticated', 'service_role')
     OR (auth.role() = 'authenticated' AND auth.uid() IS DISTINCT FROM NEW.user_id) THEN
    RAISE EXCEPTION 'FLEX_ENTRY_SELF_ONLY' USING ERRCODE = '42501';
  END IF;
  IF v_league_status IN ('draft','archived') OR v_season_status NOT IN ('open','active')
     OR v_league_hidden OR v_season_hidden OR v_registration_open IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'COMPETITION_REGISTRATION_CLOSED' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_flex_player_registration_open() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fulfil_paid_competition_order(
  _order_id uuid, _actor_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_binding public.order_entitlements%ROWTYPE;
  v_team public.league_teams%ROWTYPE;
  v_reg public.tournament_registrations%ROWTYPE;
  v_payment_id uuid; v_league_id uuid; v_division_id uuid;
  v_player_id uuid; v_player_status text; v_changed boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  SELECT * INTO v_binding FROM public.order_entitlements WHERE order_id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('fulfilled', false, 'skipped', true); END IF;
  IF v_order.status::text <> 'paid' OR v_order.user_id IS NULL
     OR v_order.user_id IS DISTINCT FROM v_binding.user_id
     OR v_binding.amount_cents <= 0 OR v_order.total_cents IS DISTINCT FROM v_binding.amount_cents
     OR nullif(btrim(v_order.currency), '') IS NULL
     OR upper(v_order.currency) IS DISTINCT FROM upper(v_binding.currency) THEN
    RAISE EXCEPTION 'competition_binding_mismatch';
  END IF;

  -- Lock and validate the immutable target before applying any effect.
  IF v_binding.kind = 'flex_entry' THEN
    SELECT s.league_id INTO v_league_id FROM public.league_seasons s
      WHERE s.id = v_binding.target_id FOR SHARE;
    IF NOT FOUND OR v_binding.competition_season_id IS DISTINCT FROM v_binding.target_id
       OR v_binding.competition_league_id IS DISTINCT FROM v_league_id THEN
      RAISE EXCEPTION 'competition_target_mismatch';
    END IF;
    SELECT p.id, p.status INTO v_player_id, v_player_status FROM public.flex_players p
      WHERE p.season_id = v_binding.target_id AND p.user_id = v_binding.user_id FOR UPDATE;
    IF v_player_id IS NOT NULL AND v_player_status <> 'active' THEN
      RAISE EXCEPTION 'competition_target_not_active';
    END IF;
  ELSIF v_binding.kind = 'league_entry' THEN
    SELECT * INTO v_team FROM public.league_teams WHERE id = v_binding.target_id FOR UPDATE;
    IF NOT FOUND OR v_team.captain_user_id IS DISTINCT FROM v_binding.user_id
       OR v_team.amount_cents IS DISTINCT FROM v_binding.amount_cents
       OR v_team.season_id IS DISTINCT FROM v_binding.competition_season_id
       OR v_team.status::text NOT IN ('pending_payment','confirmed') THEN
      RAISE EXCEPTION 'competition_target_mismatch';
    END IF;
    SELECT s.league_id INTO v_league_id FROM public.league_seasons s WHERE s.id = v_team.season_id FOR SHARE;
    IF NOT FOUND OR v_binding.competition_league_id IS DISTINCT FROM v_league_id THEN
      RAISE EXCEPTION 'competition_target_mismatch';
    END IF;
  ELSIF v_binding.kind = 'tournament_entry' THEN
    SELECT * INTO v_reg FROM public.tournament_registrations WHERE id = v_binding.target_id FOR UPDATE;
    IF NOT FOUND OR v_reg.user_id IS DISTINCT FROM v_binding.user_id
       OR v_reg.amount_cents IS DISTINCT FROM v_binding.amount_cents OR v_reg.cancelled_at IS NOT NULL
       OR v_reg.status::text NOT IN ('pending_payment','waitlist','confirmed') THEN
      RAISE EXCEPTION 'competition_target_mismatch';
    END IF;
  ELSE RAISE EXCEPTION 'competition_kind_invalid';
  END IF;

  SELECT p.id INTO v_payment_id FROM public.payments p
    WHERE p.order_id = v_order.id AND p.user_id = v_binding.user_id
      AND p.status::text = 'succeeded' AND p.provider::text IN ('hitpay','duitnow','whatsapp')
      AND p.amount_cents = v_binding.amount_cents AND upper(p.currency) = upper(v_binding.currency)
      AND nullif(btrim(p.provider_ref), '') IS NOT NULL
    ORDER BY p.created_at, p.id LIMIT 1 FOR SHARE;
  IF v_payment_id IS NULL THEN RAISE EXCEPTION 'competition_payment_evidence_missing'; END IF;

  IF v_binding.kind = 'flex_entry' AND v_player_id IS NULL THEN
    SELECT d.id INTO v_division_id FROM public.league_divisions d
      WHERE d.league_id = v_league_id
        AND d.code = CASE WHEN v_binding.division_code = 'smart_placement' THEN 'C' ELSE v_binding.division_code END;
    IF v_division_id IS NULL AND v_binding.division_code = 'smart_placement' THEN
      SELECT d.id INTO v_division_id FROM public.league_divisions d
        WHERE d.league_id = v_league_id ORDER BY d.sort DESC, d.id LIMIT 1;
    END IF;
    IF v_division_id IS NULL THEN RAISE EXCEPTION 'competition_division_unavailable'; END IF;
    INSERT INTO public.flex_players(season_id, user_id, division_id, rating, rating_deviation)
      VALUES (v_binding.target_id, v_binding.user_id, v_division_id, 1500, 350);
    v_changed := true;
  ELSIF v_binding.kind = 'league_entry' THEN
    IF v_team.currency IS NULL THEN
      PERFORM public.bind_legacy_team_currency(v_team.id);
      SELECT * INTO v_team FROM public.league_teams WHERE id = v_team.id;
    END IF;
    IF upper(v_team.currency) IS DISTINCT FROM upper(v_binding.currency) THEN
      RAISE EXCEPTION 'competition_target_currency_mismatch';
    END IF;
    IF v_team.status::text = 'pending_payment' THEN
      UPDATE public.league_teams SET status = 'confirmed', approved_by = coalesce(_actor_id, v_binding.user_id), approved_at = now()
        WHERE id = v_team.id;
      v_changed := true;
    END IF;
  ELSIF v_binding.kind = 'tournament_entry' AND v_reg.status::text IN ('pending_payment','waitlist') THEN
    UPDATE public.tournament_registrations SET status = 'confirmed', approved_by = coalesce(_actor_id, v_binding.user_id), approved_at = now()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;
    -- The capacity trigger may rewrite a requested confirmation to waitlist.
    -- Raising here rolls that write and its count trigger back before the
    -- binding or confirmation audit can claim success.
    IF v_reg.status::text IS DISTINCT FROM 'confirmed' THEN
      RAISE EXCEPTION 'competition_tournament_capacity_unavailable: retry when a place opens; request a fresh recovery preview'
        USING ERRCODE = 'P0001';
    END IF;
    v_changed := true;
  END IF;
  IF v_binding.state = 'pending' THEN
    UPDATE public.order_entitlements SET state = 'fulfilled', fulfilled_at = now() WHERE id = v_binding.id;
    v_changed := true;
  END IF;
  IF v_changed THEN
    INSERT INTO public.store_audit_log(actor, action, entity, entity_id, after)
      VALUES (_actor_id, v_binding.kind || '_confirmed', 'payments', v_payment_id,
        jsonb_build_object('order_id', v_order.id, 'target_id', v_binding.target_id, 'binding_state', 'fulfilled'));
  END IF;
  RETURN jsonb_build_object('fulfilled', v_changed, 'skipped', NOT v_changed);
END $$;
REVOKE ALL ON FUNCTION public.fulfil_paid_competition_order(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfil_paid_competition_order(uuid, uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
