SET LOCAL lock_timeout = '8s';

-- Weekly plan completions are written only by the server after plan validation.
DROP POLICY IF EXISTS "plan_completions insert own" ON public.plan_item_completions;
REVOKE INSERT ON public.plan_item_completions FROM authenticated, anon;
GRANT ALL ON public.plan_item_completions TO service_role;

-- Players cannot self-confirm a paid tournament entry or self-promote status.
CREATE OR REPLACE FUNCTION public.guard_tournament_registration_self_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  _uid uuid := auth.uid();
  _t record;
  _price int;
BEGIN
  IF _uid IS NULL OR public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin') THEN
    RETURN NEW;
  END IF;
  SELECT fee_cents, early_bird_pct, early_bird_until, created_by, organizer_user_id
    INTO _t FROM public.tournaments WHERE id = NEW.tournament_id;
  IF _t.created_by = _uid OR _t.organizer_user_id = _uid THEN
    RETURN NEW;
  END IF;
  _price := COALESCE(_t.fee_cents, 0);
  IF _price > 0 AND _t.early_bird_pct IS NOT NULL AND _t.early_bird_until IS NOT NULL AND now() < _t.early_bird_until THEN
    _price := GREATEST(0, round(_price * (1 - _t.early_bird_pct / 100.0)));
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status::text = 'confirmed' AND _price > 0 THEN
      RAISE EXCEPTION 'payment_required' USING ERRCODE = '42501';
    END IF;
    IF NEW.status::text NOT IN ('pending_payment','confirmed','waitlist') THEN
      RAISE EXCEPTION 'invalid_registration_status' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status::text <> 'withdrawn' THEN
      RAISE EXCEPTION 'status_change_not_allowed' USING ERRCODE = '42501';
    END IF;
    IF NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by THEN
      RAISE EXCEPTION 'field_change_not_allowed' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_tournament_registration_self_status() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_treg_guard_self_status ON public.tournament_registrations;
CREATE TRIGGER trg_treg_guard_self_status
  BEFORE INSERT OR UPDATE ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_registration_self_status();

-- Unused by the app: close to client roles.
REVOKE EXECUTE ON FUNCTION public.get_user_no_show_participant_ids(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_top_card_referrers(text, int4) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_no_show_participant_ids(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_top_card_referrers(text, int4) TO service_role;

-- Captain identity only for public profiles (or the captain themself).
CREATE OR REPLACE FUNCTION public.list_public_league_teams(_season_id uuid DEFAULT NULL::uuid, _team_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(id uuid, season_id uuid, name text, club_id uuid, captain_user_id uuid, status text, featured boolean, created_at timestamp with time zone, captain_display_name text, captain_avatar_url text, captain_display_tier text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT t.id, t.season_id, t.name, t.club_id, t.captain_user_id, t.status::text,
    COALESCE(t.featured, false), t.created_at,
    p.display_name, p.avatar_url, p.display_tier::text
  FROM public.league_teams t
  LEFT JOIN public.profiles p ON p.id = t.captain_user_id
    AND (p.is_public = true OR p.id = auth.uid())
  WHERE auth.uid() IS NOT NULL
    AND (_season_id IS NULL OR t.season_id = _season_id)
    AND (_team_ids IS NULL OR t.id = ANY(_team_ids))
  ORDER BY t.created_at ASC;
$function$;