-- 022 T231 / spec 007 FR-014 — a recurrence rule creates a series, not one
-- session.
--
-- The create form offers Daily / Weekly / Biweekly / Monthly. Until now the
-- rule was stored and exactly one row was written, so the form promised a
-- series it never created.
--
-- The date maths lives in `src/lib/session-recurrence.ts` (pure, unit-tested);
-- this function only inserts the additional occurrences it is handed, in one
-- transaction, copying the parent's settings so every occurrence is a real
-- session with its own slug (insert trigger), roster and QR token.
--
-- Idempotent: the unique index on (parent_session_id, start_at) makes a retry a
-- no-op. Rows with a NULL parent are unaffected (NULLs are distinct).
--
-- Applied only by the coordinator with the other pending migrations.

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS series_index smallint;

CREATE UNIQUE INDEX IF NOT EXISTS sessions_series_unique
  ON public.sessions (parent_session_id, start_at);

CREATE OR REPLACE FUNCTION public.create_session_series(
  p_parent_id uuid,
  p_starts timestamptz[]
)
RETURNS TABLE(created_session_id uuid, created_series_index smallint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_parent public.sessions;
  v_start timestamptz;
  v_idx smallint := 0;
  v_new_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF p_parent_id IS NULL OR p_starts IS NULL
     OR cardinality(p_starts) = 0 OR cardinality(p_starts) > 51 THEN
    RAISE EXCEPTION 'SESSION_SERIES_INVALID' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_parent
  FROM public.sessions
  WHERE id = p_parent_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SESSION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_parent.host_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'NOT_SESSION_HOST' USING ERRCODE = '42501';
  END IF;

  FOREACH v_start IN ARRAY p_starts LOOP
    v_idx := v_idx + 1;
    v_new_id := NULL;

    INSERT INTO public.sessions (
      title, description, sport_id, club_id, start_at, end_at,
      venue_name, venue_address, venue_type, lat, lng, capacity,
      fee_cents, currency, visibility, access, min_skill,
      recurrence_rule, game_template, min_games_per_team,
      include_host, gender, play_format, photographer,
      payment_qr_url, payment_qr_verified, sport_settings, host_id,
      parent_session_id, series_index
    ) VALUES (
      v_parent.title, v_parent.description, v_parent.sport_id, v_parent.club_id,
      v_start,
      CASE WHEN v_parent.end_at IS NULL THEN NULL
           ELSE v_start + (v_parent.end_at - v_parent.start_at) END,
      v_parent.venue_name, v_parent.venue_address, v_parent.venue_type,
      v_parent.lat, v_parent.lng, v_parent.capacity,
      v_parent.fee_cents, v_parent.currency, v_parent.visibility, v_parent.access,
      v_parent.min_skill, v_parent.recurrence_rule, v_parent.game_template,
      v_parent.min_games_per_team, v_parent.include_host, v_parent.gender,
      v_parent.play_format, v_parent.photographer, v_parent.payment_qr_url,
      v_parent.payment_qr_verified, v_parent.sport_settings, v_parent.host_id,
      p_parent_id, v_idx
    )
    ON CONFLICT (parent_session_id, start_at) DO NOTHING
    RETURNING id INTO v_new_id;

    IF v_new_id IS NOT NULL THEN
      IF COALESCE(v_parent.include_host, true) THEN
        INSERT INTO public.session_participants(session_id, user_id, status)
        VALUES (v_new_id, v_parent.host_id, 'joined'::public.participant_status)
        ON CONFLICT (session_id, user_id) DO NOTHING;
      END IF;

      created_session_id := v_new_id;
      created_series_index := v_idx;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.create_session_series(uuid, timestamptz[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_session_series(uuid, timestamptz[])
  TO authenticated, service_role;

COMMENT ON FUNCTION public.create_session_series(uuid, timestamptz[]) IS
  'Host-only. Inserts the additional occurrences of a recurring session, copying the parent settings, in one transaction. Idempotent on (parent_session_id, start_at).';

NOTIFY pgrst, 'reload schema';
