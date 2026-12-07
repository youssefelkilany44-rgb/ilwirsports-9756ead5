-- Team sheets follow the recurring series.
--
-- A recurring session's children were created with no session_lineup_settings row,
-- so every week started with a blank sheet even when the host had set one up
-- (formation, team count and custom team names) on an earlier occurrence. Both
-- creation paths now copy the settings:
--   1. create_session_series (host creates the whole series) copies the parent's row.
--   2. advance_free_recurring_sessions (cron rollover creates the next occurrence)
--      copies the most recent occurrence that has a row, so host edits on later
--      weeks carry forward.
-- Spots are deliberately not copied: each week has its own roster, and the host
-- places himself or picks his own spot per session.
--
-- Function signatures are unchanged, so existing grants still apply.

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

      -- The team sheet follows the series. Each occurrence starts with the parent's
      -- lineup (teams, formation, position limits and custom names) instead of a
      -- blank sheet the host must rebuild by hand every week.
      INSERT INTO public.session_lineup_settings (session_id, enabled, team_count, formation, position_limits, teams, updated_by)
      SELECT v_new_id, l.enabled, l.team_count, l.formation, l.position_limits, l.teams, v_user_id
      FROM public.session_lineup_settings l
      WHERE l.session_id = p_parent_id
      ON CONFLICT (session_id) DO NOTHING;

      created_session_id := v_new_id;
      created_series_index := v_idx;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_free_recurring_sessions(p_limit integer DEFAULT 40)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_root public.sessions%ROWTYPE;
  v_last public.sessions%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_freq text;
  v_interval integer;
  v_next_index integer;
  v_attempts integer;
  v_next timestamptz;
  v_new_id uuid;
  v_created integer := 0;
  v_existing integer;
  v_duration interval;
  v_anchor_local timestamp;
  v_next_local timestamp;
  v_month_local timestamp;
  v_day integer;
  v_ordinal text;
  v_title text;
  v_pattern text;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'INVALID_ROLLOVER_LIMIT' USING ERRCODE = '22023';
  END IF;
  IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('ilwir.free_recurring_rollover.v1',0)) THEN
    RETURN 0;
  END IF;

  FOR v_root IN
    SELECT s.* FROM public.sessions s
    WHERE s.parent_session_id IS NULL
      AND s.recurrence_rule ~* '^FREQ=(DAILY|WEEKLY|MONTHLY)(;INTERVAL=[1-9][0-9]?)?$'
      AND s.status::text <> 'cancelled'
      AND s.end_at IS NOT NULL
      AND s.end_at > s.start_at
      AND s.end_at <= clock_timestamp()
      AND NOT EXISTS (
        SELECT 1 FROM public.sessions c
        WHERE c.parent_session_id = s.id
          AND c.status::text <> 'cancelled'
          AND c.end_at > clock_timestamp()
      )
      -- Pre-rollout roots months old did NOT consent to an indefinite restart.
      -- The owner's 15 Nov Sunday root is included; old Aug/Sep roots are not.
      AND s.created_at >= '2026-11-01T00:00:00+08:00'::timestamptz
    ORDER BY s.created_at DESC, s.id
    LIMIT p_limit
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    BEGIN
      -- A paid active membership continues using the existing 7-child
      -- implementation, rather than this Free rollover. No tier lookup
      -- failure may be interpreted as permission to grant unlimited hosting.
      IF public._internal_membership_tier(v_root.host_id)::text IN ('plus','pro','elite') THEN
        CONTINUE;
      END IF;

      SELECT s.* INTO v_last FROM public.sessions s
      WHERE s.id = v_root.id OR s.parent_session_id = v_root.id
      ORDER BY s.start_at DESC, s.id DESC LIMIT 1;
      IF NOT FOUND OR v_last.status::text = 'cancelled' OR v_last.end_at IS NULL
         OR v_last.end_at > v_now THEN CONTINUE; END IF;

      SELECT count(*) INTO v_existing FROM public.sessions s
      WHERE s.host_id = v_root.host_id AND s.status::text <> 'cancelled'
        AND s.start_at >= v_now;
      IF v_existing >= 2 THEN CONTINUE; END IF;

      -- One future occurrence only. Do not retroactively create missed games.
      -- Root-relative dates avoid monthly 31st->28th->28th drift.
      v_freq := upper((regexp_match(v_root.recurrence_rule, 'FREQ=(DAILY|WEEKLY|MONTHLY)', 'i'))[1]);
      v_interval := COALESCE((regexp_match(v_root.recurrence_rule, 'INTERVAL=([0-9]+)', 'i'))[1]::int,1);
      v_next_index := COALESCE(v_last.series_index,0) + 1;
      v_duration := v_root.end_at - v_root.start_at;
      v_anchor_local := v_root.start_at AT TIME ZONE 'Asia/Kuala_Lumpur';
      v_attempts := 0;
      LOOP
        EXIT WHEN v_attempts >= 1000 OR v_next_index >= 32000;
        IF v_freq = 'DAILY' THEN
          v_next := v_root.start_at + make_interval(days => v_next_index * v_interval);
        ELSIF v_freq = 'WEEKLY' THEN
          v_next := v_root.start_at + make_interval(days => v_next_index * v_interval * 7);
        ELSE
          v_month_local := date_trunc('month',v_anchor_local) + make_interval(months => v_next_index * v_interval);
          v_day := LEAST(
            EXTRACT(day FROM v_anchor_local)::int,
            EXTRACT(day FROM (v_month_local + interval '1 month - 1 day'))::int
          );
          v_next_local := v_month_local + make_interval(days => v_day - 1)
            + (v_anchor_local - date_trunc('day',v_anchor_local));
          v_next := v_next_local AT TIME ZONE 'Asia/Kuala_Lumpur';
        END IF;
        EXIT WHEN v_next > v_now;
        v_next_index := v_next_index + 1;
        v_attempts := v_attempts + 1;
      END LOOP;
      IF v_next_index >= 32000 OR v_next <= v_now THEN CONTINUE; END IF;

      -- Change the exact date token in an explicitly dated title when present
      -- (e.g. '15th Nov' => '22nd Nov'). Do not rewrite all owner-authored text.
      v_title := v_root.title;
      v_day := EXTRACT(day FROM (v_next AT TIME ZONE 'Asia/Kuala_Lumpur'))::int;
      v_ordinal := CASE WHEN v_day % 100 IN (11,12,13) THEN 'th'
        WHEN v_day % 10 = 1 THEN 'st'
        WHEN v_day % 10 = 2 THEN 'nd'
        WHEN v_day % 10 = 3 THEN 'rd' ELSE 'th' END;
      v_pattern := '\m' || EXTRACT(day FROM v_anchor_local)::int::text
        || '(st|nd|rd|th)?[[:space:]]+' || to_char(v_anchor_local,'Mon') || '\M';
      v_title := regexp_replace(v_title,v_pattern,v_day::text || v_ordinal || ' '
        || to_char(v_next AT TIME ZONE 'Asia/Kuala_Lumpur','Mon'),'i');

      v_new_id := NULL;
      INSERT INTO public.sessions (
        title,description,sport_id,club_id,start_at,end_at,
        venue_name,venue_address,venue_type,lat,lng,capacity,
        fee_cents,currency,visibility,access,min_skill,
        recurrence_rule,game_template,min_games_per_team,
        include_host,gender,play_format,photographer,
        payment_qr_url,payment_qr_verified,sport_settings,host_id,
        parent_session_id,series_index
      ) VALUES (
        v_title,v_root.description,v_root.sport_id,v_root.club_id,
        v_next,v_next + v_duration,
        v_root.venue_name,v_root.venue_address,v_root.venue_type,
        v_root.lat,v_root.lng,v_root.capacity,v_root.fee_cents,
        v_root.currency,v_root.visibility,v_root.access,v_root.min_skill,
        v_root.recurrence_rule,v_root.game_template,v_root.min_games_per_team,
        v_root.include_host,v_root.gender,v_root.play_format,v_root.photographer,
        v_root.payment_qr_url,v_root.payment_qr_verified,v_root.sport_settings,v_root.host_id,
        v_root.id,v_next_index::smallint
      )
      ON CONFLICT (parent_session_id,start_at) DO NOTHING
      RETURNING id INTO v_new_id;

      IF v_new_id IS NOT NULL THEN
        IF COALESCE(v_root.include_host,true) THEN
          INSERT INTO public.session_participants(session_id,user_id,status)
          VALUES (v_new_id,v_root.host_id,'joined'::public.participant_status)
          ON CONFLICT (session_id,user_id) DO NOTHING;
        END IF;
        -- The team sheet follows the series. Copy the lineup of the most recent
        -- occurrence that has one (the root included), so host edits on later
        -- weeks - renamed teams, a new shape - carry forward to the next one.
        INSERT INTO public.session_lineup_settings (session_id, enabled, team_count, formation, position_limits, teams, updated_by)
        SELECT v_new_id, l.enabled, l.team_count, l.formation, l.position_limits, l.teams, v_root.host_id
        FROM public.session_lineup_settings l
        JOIN public.sessions s ON s.id = l.session_id
        WHERE l.session_id = v_root.id OR s.parent_session_id = v_root.id
        ORDER BY s.start_at DESC
        LIMIT 1
        ON CONFLICT (session_id) DO NOTHING;
        INSERT INTO public.session_recurrence_rollover_audit(root_session_id,next_session_id,action,note)
        VALUES(v_root.id,v_new_id,'created','Free host rollover after the previous occurrence ended');
        v_created := v_created + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- One bad legacy match never prevents all other hosts from recurring.
      INSERT INTO public.session_recurrence_rollover_audit(root_session_id,action,note)
      VALUES(v_root.id,'failed',LEFT(SQLSTATE || ': ' || SQLERRM,500));
    END;
  END LOOP;
  RETURN v_created;
END
$function$;

NOTIFY pgrst, 'reload schema';
