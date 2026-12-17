-- ============================================================================
-- Mirror of drizzle/migrations/0016_security_selected_findings_dec17.sql
-- (applied live by the platform 2026-12-17). Live verification:
--   select position('auth.role()' in pg_get_functiondef('public.can_view_session(uuid,uuid)'::regprocedure)) > 0,
--          position('guest_token' in pg_get_functiondef('public.les_lookup_guest_order_v1(text,text)'::regprocedure)) = 0;
--   select tgname from pg_trigger where tgname in
--     ('organizer_payouts_forbid_self_paid','league_team_players_require_connection');
-- Idempotent: CREATE OR REPLACE functions, DROP TRIGGER IF EXISTS + CREATE.
-- ============================================================================
SET lock_timeout = '8s';

-- 1) can_view_session: callers may only ask about themselves.
CREATE OR REPLACE FUNCTION public.can_view_session(_session_id uuid, _user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (
    _user_id IS NULL
    OR _user_id = auth.uid()
    OR COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
  ) AND EXISTS (
    SELECT 1 FROM public.sessions s
    WHERE s.id = _session_id
      AND (
        (s.visibility = 'public'::public.session_visibility
          AND s.status <> 'cancelled'::public.session_status)
        OR (_user_id IS NOT NULL
          AND s.visibility = 'unlisted'::public.session_visibility
          AND s.status <> 'cancelled'::public.session_status)
        OR s.host_id = _user_id
        OR public.is_session_participant(s.id, _user_id)
        OR public.has_session_invite(s.id, _user_id)
        OR EXISTS (
          SELECT 1 FROM public.session_access_requests sar
          WHERE sar.session_id = s.id
            AND sar.user_id = _user_id
            AND sar.status = 'approved'
        )
      )
  )
$function$;

-- 2) Venue activity counts: public sessions only.
CREATE OR REPLACE FUNCTION public.get_venue_activity_counts(_venue_ids uuid[], _sport_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(venue_id uuid, session_count bigint, booking_count bigint, attendance_count bigint, favorite_count bigint, recent_session_count bigint, repeat_host_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH s AS (
    SELECT id, venue_id, host_id, start_at
      FROM public.sessions
     WHERE venue_id = ANY(_venue_ids)
       AND status <> 'cancelled'
       AND visibility = 'public'::public.session_visibility
       AND (_sport_id IS NULL OR sport_id = _sport_id)
  ),
  sess AS (
    SELECT s.venue_id,
           count(DISTINCT s.id) AS session_count,
           count(DISTINCT s.id) FILTER (WHERE s.start_at > now() - interval '7 days') AS recent_session_count
    FROM s
    GROUP BY s.venue_id
  ),
  parts AS (
    SELECT s.venue_id,
           count(sp.id) FILTER (WHERE sp.status IN ('joined','attended')) AS booking_count,
           count(sp.id) FILTER (WHERE sp.status = 'attended') AS attendance_count
    FROM s
    LEFT JOIN public.session_participants sp ON sp.session_id = s.id
    GROUP BY s.venue_id
  ),
  hosts AS (
    SELECT venue_id,
           count(*) FILTER (WHERE n > 1) AS repeat_host_count
    FROM (
      SELECT venue_id, host_id, count(*) AS n
      FROM s
      GROUP BY venue_id, host_id
    ) h
    GROUP BY venue_id
  ),
  favs AS (
    SELECT venue_id, count(*) AS favorite_count
      FROM public.user_favorite_venues
     WHERE venue_id = ANY(_venue_ids)
     GROUP BY venue_id
  )
  SELECT v.id AS venue_id,
         COALESCE(sess.session_count, 0)         AS session_count,
         COALESCE(parts.booking_count, 0)        AS booking_count,
         COALESCE(parts.attendance_count, 0)     AS attendance_count,
         COALESCE(favs.favorite_count, 0)        AS favorite_count,
         COALESCE(sess.recent_session_count, 0)  AS recent_session_count,
         COALESCE(hosts.repeat_host_count, 0)    AS repeat_host_count
    FROM unnest(_venue_ids) AS v(id)
    LEFT JOIN sess  ON sess.venue_id  = v.id
    LEFT JOIN parts ON parts.venue_id = v.id
    LEFT JOIN hosts ON hosts.venue_id = v.id
    LEFT JOIN favs  ON favs.venue_id  = v.id;
$function$;

-- 3) LES guest order lookup: status summary only, never the guest capability.
CREATE OR REPLACE FUNCTION public.les_lookup_guest_order_v1(_order_ref text, _contact text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_contact text := lower(btrim(COALESCE(_contact, '')));
  v_ref text := upper(btrim(COALESCE(_order_ref, '')));
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'service_role_required' USING ERRCODE = '42501';
  END IF;
  IF v_ref = '' OR v_contact = '' THEN RETURN NULL; END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE store_slug = 'littleegyptshop'
    AND upper(left(id::text, 8)) = v_ref
    AND (
      lower(COALESCE(guest_email, '')) = v_contact
      OR regexp_replace(COALESCE(shipping_phone, ''), '\D', '', 'g')
         = regexp_replace(v_contact, '\D', '', 'g')
    )
  ORDER BY created_at DESC
  LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  RETURN jsonb_build_object(
    'order_ref', upper(left(v_order.id::text, 8)),
    'status', v_order.status,
    'payment_method', v_order.payment_method,
    'total_cents', v_order.total_cents,
    'currency', v_order.currency,
    'created_at', v_order.created_at
  );
END $function$;

-- 4) Organizer payouts: nobody marks their own payout paid.
CREATE OR REPLACE FUNCTION public.forbid_self_paid_payout()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.status::text = 'paid'
     AND (TG_OP = 'INSERT' OR OLD.status::text IS DISTINCT FROM 'paid')
     AND (NEW.organizer_user_id = auth.uid() OR NEW.paid_by = NEW.organizer_user_id) THEN
    RAISE EXCEPTION 'SELF_PAYOUT_FORBIDDEN: a payout must be marked paid by someone other than its recipient'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.forbid_self_paid_payout() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS organizer_payouts_forbid_self_paid ON public.organizer_payouts;
CREATE TRIGGER organizer_payouts_forbid_self_paid
  BEFORE INSERT OR UPDATE ON public.organizer_payouts
  FOR EACH ROW EXECUTE FUNCTION public.forbid_self_paid_payout();

-- 5) League rosters: a captain adds only connected players.
CREATE OR REPLACE FUNCTION public.enforce_league_roster_connection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_captain uuid;
  v_actor uuid := auth.uid();
BEGIN
  SELECT t.captain_user_id INTO v_captain FROM public.league_teams t WHERE t.id = NEW.team_id;
  IF v_captain IS NULL OR NEW.user_id = v_captain OR NEW.user_id = v_actor THEN
    RETURN NEW;
  END IF;
  IF v_actor IS NOT NULL AND v_actor <> v_captain
     AND (public.has_role(v_actor, 'admin'::public.app_role)
       OR public.is_league_team_organizer(NEW.team_id, v_actor)) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
       SELECT 1 FROM public.friendships f
        WHERE f.status = 'accepted'::public.friendship_status
          AND ((f.requester_id = v_captain AND f.addressee_id = NEW.user_id)
            OR (f.addressee_id = v_captain AND f.requester_id = NEW.user_id)))
     OR EXISTS (
       SELECT 1 FROM public.club_members a
         JOIN public.club_members b ON b.club_id = a.club_id
        WHERE a.user_id = v_captain AND b.user_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'roster_player_not_connected: add players who are your friends or clubmates'
    USING ERRCODE = '42501';
END $function$;
REVOKE ALL ON FUNCTION public.enforce_league_roster_connection() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS league_team_players_require_connection ON public.league_team_players;
CREATE TRIGGER league_team_players_require_connection
  BEFORE INSERT ON public.league_team_players
  FOR EACH ROW EXECUTE FUNCTION public.enforce_league_roster_connection();