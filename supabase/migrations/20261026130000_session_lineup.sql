-- 023 T10: session lineup (FR-008 settings, FR-009 spots).
-- New tables and RPCs only. Does NOT alter public.session_participants or its column grants.
-- Freeing a spot:
--   * payment rejected  -> AFTER UPDATE trigger on public.participant_payments (not session_participants);
--   * leave / kick / cancel -> no trigger on session_participants. A spot is live only while its
--     participant is an active player (joined or attended). Stale rows are hidden by RLS, removed by
--     the next claim or settings change, and never counted against a cap or a slot.
-- Join + claim: public.join_and_claim_lineup_spot calls the existing public.join_session and claims in
-- the same transaction, so a failed claim also rolls the join back.

SET lock_timeout = '8s';

-- ---------------------------------------------------------------------------
-- FR-008: settings (one row per session; written only through host_set_lineup_settings).
-- Formation names are validated in code (src/lib/lineup/formations.ts). position_limits holds the
-- slot keys of the formation (slot -> cap, numbered slots cap 1) plus SUB.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.session_lineup_settings (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  team_count integer NOT NULL DEFAULT 2 CHECK (team_count BETWEEN 2 AND 4),
  formation text NOT NULL CHECK (char_length(formation) BETWEEN 1 AND 20),
  position_limits jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(position_limits) = 'object'),
  teams jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(teams) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

-- ---------------------------------------------------------------------------
-- FR-009: spots. team_index 0..3 (max 4 teams). slot_key is the formation slot or 'SUB'.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.session_lineup_spots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_index integer NOT NULL CHECK (team_index BETWEEN 0 AND 3),
  slot_key text NOT NULL CHECK (slot_key ~ '^[A-Z][A-Z0-9]{0,7}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  moved_by uuid,
  CONSTRAINT session_lineup_spots_session_user_key UNIQUE (session_id, user_id)
);

-- The race guard: one player per named slot per team. SUB is not unique (capped in the RPC).
CREATE UNIQUE INDEX IF NOT EXISTS session_lineup_spots_slot_key
  ON public.session_lineup_spots (session_id, team_index, slot_key)
  WHERE slot_key <> 'SUB';

-- ---------------------------------------------------------------------------
-- Helper: is this user an active player of the session? Reads session_participants as definer,
-- so RLS on that table does not hide the answer.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.session_lineup_player_active(p_session_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.session_participants sp
     WHERE sp.session_id = p_session_id
       AND sp.user_id = p_user_id
       AND sp.status::text IN ('joined', 'attended')
  )
$$;

REVOKE ALL ON FUNCTION public.session_lineup_player_active(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.session_lineup_player_active(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Core placement. Called by claim (player), join_and_claim (player) and host_move (service role).
-- Caller must lock nothing: the session row and the settings row are locked here.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._place_lineup_spot(
  p_session_id uuid,
  p_user_id uuid,
  p_team_index integer,
  p_slot_key text,
  p_moved_by uuid,
  p_is_host_move boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_host uuid;
  v_status text;
  v_end timestamptz;
  v_locked boolean;
  v_team_count integer;
  v_limits jsonb;
  v_enabled boolean;
  v_sub_cap integer;
  v_sub_count integer;
BEGIN
  SELECT s.host_id, s.status::text, s.end_at, COALESCE(s.joins_locked, false)
    INTO v_host, v_status, v_end, v_locked
    FROM public.sessions s
   WHERE s.id = p_session_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_status IN ('completed', 'cancelled') OR (v_end IS NOT NULL AND v_end < now()) THEN
    RAISE EXCEPTION 'SESSION_ENDED' USING ERRCODE = 'P0001';
  END IF;

  IF NOT p_is_host_move AND v_locked AND p_user_id <> v_host THEN
    RAISE EXCEPTION 'JOINS_LOCKED' USING ERRCODE = 'P0001';
  END IF;

  -- Serializes every claim and move on this session.
  SELECT l.team_count, l.position_limits, l.enabled
    INTO v_team_count, v_limits, v_enabled
    FROM public.session_lineup_settings l
   WHERE l.session_id = p_session_id
     FOR UPDATE;
  IF NOT FOUND OR NOT v_enabled THEN
    RAISE EXCEPTION 'LINEUP_DISABLED' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.session_lineup_player_active(p_session_id, p_user_id) THEN
    RAISE EXCEPTION 'NOT_PARTICIPANT' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.participant_payments pp
     WHERE pp.session_id = p_session_id
       AND pp.user_id = p_user_id
       AND pp.status::text = 'rejected'
  ) THEN
    RAISE EXCEPTION 'PAYMENT_REJECTED' USING ERRCODE = 'P0001';
  END IF;

  IF p_team_index IS NULL OR p_team_index < 0 OR p_team_index >= v_team_count THEN
    RAISE EXCEPTION 'TEAM_OUT_OF_RANGE' USING ERRCODE = 'P0001';
  END IF;

  IF p_slot_key IS NULL OR (p_slot_key <> 'SUB' AND NOT (v_limits ? p_slot_key)) THEN
    RAISE EXCEPTION 'SLOT_UNKNOWN' USING ERRCODE = 'P0001';
  END IF;

  -- Stale rows (players no longer active) never hold a slot or a SUB place.
  DELETE FROM public.session_lineup_spots s
   WHERE s.session_id = p_session_id
     AND NOT public.session_lineup_player_active(s.session_id, s.user_id);

  IF p_slot_key = 'SUB' THEN
    v_sub_cap := COALESCE((v_limits ->> 'SUB')::integer, 0);
    SELECT count(*)::integer
      INTO v_sub_count
      FROM public.session_lineup_spots s
     WHERE s.session_id = p_session_id
       AND s.team_index = p_team_index
       AND s.slot_key = 'SUB'
       AND s.user_id <> p_user_id;
    IF v_sub_count >= v_sub_cap THEN
      RAISE EXCEPTION 'SUB_CAP_FULL' USING ERRCODE = 'P0001';
    END IF;
  ELSIF EXISTS (
    SELECT 1
      FROM public.session_lineup_spots s
     WHERE s.session_id = p_session_id
       AND s.team_index = p_team_index
       AND s.slot_key = p_slot_key
       AND s.user_id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'SLOT_TAKEN' USING ERRCODE = 'P0001';
  END IF;

  BEGIN
    INSERT INTO public.session_lineup_spots (session_id, user_id, team_index, slot_key, moved_by, created_at, updated_at)
    VALUES (p_session_id, p_user_id, p_team_index, p_slot_key, p_moved_by, now(), now())
    ON CONFLICT (session_id, user_id) DO UPDATE
      SET team_index = EXCLUDED.team_index,
          slot_key = EXCLUDED.slot_key,
          moved_by = EXCLUDED.moved_by,
          updated_at = now();
  EXCEPTION WHEN unique_violation THEN
    -- The UNIQUE index is the race guard: a concurrent writer that won the slot lands here.
    RAISE EXCEPTION 'SLOT_TAKEN' USING ERRCODE = 'P0001';
  END;

  RETURN jsonb_build_object('team_index', p_team_index, 'slot_key', p_slot_key);
END
$$;

REVOKE ALL ON FUNCTION public._place_lineup_spot(uuid, uuid, integer, text, uuid, boolean)
  FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Player: choose my own spot (joined or attended, session open, joins not locked).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_lineup_spot(p_session_id uuid, p_team_index integer, p_slot_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;
  RETURN public._place_lineup_spot(p_session_id, v_uid, p_team_index, p_slot_key, NULL, false);
END
$$;

REVOKE ALL ON FUNCTION public.claim_lineup_spot(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_lineup_spot(uuid, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Free-session / paid-session join with the spot in ONE transaction (FR-013 preferred).
-- The existing join_session does the join rules. A failed claim raises, which rolls the join back.
-- A waitlisted result has no spot, so it is refused the same way.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_and_claim_lineup_spot(p_session_id uuid, p_team_index integer, p_slot_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status text;
  v_spot jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  v_status := public.join_session(p_session_id)::text;
  IF v_status NOT IN ('joined', 'attended') THEN
    RAISE EXCEPTION 'NO_FREE_SPOT' USING ERRCODE = 'P0001';
  END IF;

  v_spot := public._place_lineup_spot(p_session_id, v_uid, p_team_index, p_slot_key, NULL, false);
  RETURN jsonb_build_object('status', v_status, 'spot', v_spot);
END
$$;

REVOKE ALL ON FUNCTION public.join_and_claim_lineup_spot(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_and_claim_lineup_spot(uuid, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Host or staff: change settings (team count, formation limits, team names).
-- Lowering team_count while anyone sits in a removed team is refused (nobody is dropped).
-- A vanished slot moves that player to SUB of the SAME team. Returns the moved players so the
-- server can send "Your host moved you" notifications.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.host_set_lineup_settings(
  p_session_id uuid,
  p_enabled boolean,
  p_team_count integer,
  p_formation text,
  p_position_limits jsonb,
  p_teams jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_host uuid;
  v_status text;
  v_end timestamptz;
  v_sub_cap integer;
  v_moved jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT s.host_id, s.status::text, s.end_at
    INTO v_host, v_status, v_end
    FROM public.sessions s
   WHERE s.id = p_session_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (v_host = v_uid OR public.has_role(v_uid, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  IF v_status IN ('completed', 'cancelled') OR (v_end IS NOT NULL AND v_end < now()) THEN
    RAISE EXCEPTION 'SESSION_ENDED' USING ERRCODE = 'P0001';
  END IF;

  IF p_team_count IS NULL OR p_team_count NOT BETWEEN 2 AND 4 THEN
    RAISE EXCEPTION 'INVALID_TEAM_COUNT' USING ERRCODE = 'P0001';
  END IF;

  IF p_formation IS NULL OR char_length(btrim(p_formation)) = 0 OR char_length(p_formation) > 20 THEN
    RAISE EXCEPTION 'INVALID_FORMATION' USING ERRCODE = 'P0001';
  END IF;

  IF p_position_limits IS NULL OR jsonb_typeof(p_position_limits) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_LIMITS' USING ERRCODE = 'P0001';
  END IF;

  -- Numbered slots cap at 1; SUB is a small integer.
  IF EXISTS (
    SELECT 1
      FROM jsonb_each_text(p_position_limits) j
     WHERE (j.key = 'SUB' AND j.value !~ '^[0-9]{1,2}$')
        OR (j.key <> 'SUB' AND (j.value <> '1' OR j.key !~ '^[A-Z][A-Z0-9]{0,7}$'))
  ) THEN
    RAISE EXCEPTION 'INVALID_LIMITS' USING ERRCODE = 'P0001';
  END IF;

  IF p_teams IS NULL OR jsonb_typeof(p_teams) <> 'array' OR jsonb_array_length(p_teams) > 4 THEN
    RAISE EXCEPTION 'INVALID_TEAMS' USING ERRCODE = 'P0001';
  END IF;

  -- Serialize with claims and moves on this session.
  PERFORM 1 FROM public.session_lineup_settings l WHERE l.session_id = p_session_id FOR UPDATE;

  -- Lowering team_count: refuse while an active player is in a removed team.
  IF EXISTS (
    SELECT 1
      FROM public.session_lineup_spots s
     WHERE s.session_id = p_session_id
       AND s.team_index >= p_team_count
       AND public.session_lineup_player_active(s.session_id, s.user_id)
  ) THEN
    RAISE EXCEPTION 'TEAM_IN_USE' USING ERRCODE = 'P0001';
  END IF;

  -- Each remaining team must still fit its active SUBs plus the players whose slot vanishes.
  v_sub_cap := COALESCE((p_position_limits ->> 'SUB')::integer, 0);
  IF EXISTS (
    SELECT 1
      FROM generate_series(0, p_team_count - 1) AS t(team_index)
     WHERE (
             SELECT count(*)
               FROM public.session_lineup_spots s
              WHERE s.session_id = p_session_id
                AND s.team_index = t.team_index
                AND s.slot_key = 'SUB'
                AND public.session_lineup_player_active(s.session_id, s.user_id)
           )
         + (
             SELECT count(*)
               FROM public.session_lineup_spots s
              WHERE s.session_id = p_session_id
                AND s.team_index = t.team_index
                AND s.slot_key <> 'SUB'
                AND NOT (p_position_limits ? s.slot_key)
                AND public.session_lineup_player_active(s.session_id, s.user_id)
           ) > v_sub_cap
  ) THEN
    RAISE EXCEPTION 'SUB_CAP_FULL' USING ERRCODE = 'P0001';
  END IF;

  -- Vanished slots: move the active player to SUB of the same team.
  WITH moved AS (
    UPDATE public.session_lineup_spots s
       SET slot_key = 'SUB',
           moved_by = v_uid,
           updated_at = now()
     WHERE s.session_id = p_session_id
       AND s.slot_key <> 'SUB'
       AND NOT (p_position_limits ? s.slot_key)
       AND public.session_lineup_player_active(s.session_id, s.user_id)
    RETURNING s.user_id, s.team_index
  )
  SELECT COALESCE(
           jsonb_agg(jsonb_build_object('user_id', m.user_id, 'team_index', m.team_index)
                     ORDER BY m.team_index, m.user_id),
           '[]'::jsonb)
    INTO v_moved
    FROM moved m;

  DELETE FROM public.session_lineup_spots s
   WHERE s.session_id = p_session_id
     AND NOT public.session_lineup_player_active(s.session_id, s.user_id);

  INSERT INTO public.session_lineup_settings
    (session_id, enabled, team_count, formation, position_limits, teams, updated_at, updated_by)
  VALUES
    (p_session_id, COALESCE(p_enabled, true), p_team_count, p_formation, p_position_limits, p_teams, now(), v_uid)
  ON CONFLICT (session_id) DO UPDATE
    SET enabled = EXCLUDED.enabled,
        team_count = EXCLUDED.team_count,
        formation = EXCLUDED.formation,
        position_limits = EXCLUDED.position_limits,
        teams = EXCLUDED.teams,
        updated_at = now(),
        updated_by = v_uid;

  RETURN jsonb_build_object('team_count', p_team_count, 'formation', p_formation, 'moved', v_moved);
END
$$;

REVOKE ALL ON FUNCTION public.host_set_lineup_settings(uuid, boolean, integer, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_set_lineup_settings(uuid, boolean, integer, text, jsonb, jsonb)
  TO authenticated;

-- ---------------------------------------------------------------------------
-- Host move (service role only; called from guarded server code). Host moves may happen even when
-- joins are locked. The player gets a notification from the server.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.host_move_lineup_spot(
  p_session_id uuid,
  p_user_id uuid,
  p_team_index integer,
  p_slot_key text,
  p_actor uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_host uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'SERVICE_ROLE_ONLY' USING ERRCODE = '42501';
  END IF;

  SELECT s.host_id INTO v_host FROM public.sessions s WHERE s.id = p_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF p_actor IS NULL OR NOT (v_host = p_actor OR public.has_role(p_actor, 'admin'::public.app_role)) THEN
    RAISE EXCEPTION 'NOT_HOST' USING ERRCODE = '42501';
  END IF;

  RETURN public._place_lineup_spot(p_session_id, p_user_id, p_team_index, p_slot_key, p_actor, true);
END
$$;

REVOKE ALL ON FUNCTION public.host_move_lineup_spot(uuid, uuid, integer, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.host_move_lineup_spot(uuid, uuid, integer, text, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Free-spot trigger: a rejected payment frees the player's spot. This is an AFTER UPDATE trigger
-- on participant_payments; session_participants is not touched.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.session_lineup_free_on_payment_reject()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status::text = 'rejected' AND OLD.status::text IS DISTINCT FROM 'rejected' THEN
    DELETE FROM public.session_lineup_spots s
     WHERE s.session_id = NEW.session_id
       AND s.user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.session_lineup_free_on_payment_reject() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_trigger
     WHERE tgname = 'session_lineup_free_on_payment_reject'
       AND tgrelid = 'public.participant_payments'::regclass
  ) THEN
    CREATE TRIGGER session_lineup_free_on_payment_reject
      AFTER UPDATE OF status ON public.participant_payments
      FOR EACH ROW
      EXECUTE FUNCTION public.session_lineup_free_on_payment_reject();
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- RLS and grants. Supabase default privileges grant broad table rights to anon and authenticated,
-- so the new tables are reset first, then only read is granted. Writes have no client path.
-- ---------------------------------------------------------------------------
ALTER TABLE public.session_lineup_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_lineup_spots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.session_lineup_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.session_lineup_spots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.session_lineup_settings TO anon, authenticated;
GRANT SELECT ON TABLE public.session_lineup_spots TO authenticated;

-- Settings follow the session: whoever can read the session can read its lineup settings.
CREATE POLICY "session_lineup_settings read with session"
  ON public.session_lineup_settings
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sessions s
       WHERE s.id = session_lineup_settings.session_id
    )
  );

-- Spots: only active players are visible (a left or removed player's stale row is hidden),
-- and only when the session itself is visible to the reader.
CREATE POLICY "session_lineup_spots read active players with session"
  ON public.session_lineup_spots
  FOR SELECT
  TO authenticated
  USING (
    public.session_lineup_player_active(session_lineup_spots.session_id, session_lineup_spots.user_id)
    AND EXISTS (
      SELECT 1 FROM public.sessions s
       WHERE s.id = session_lineup_spots.session_id
    )
  );
