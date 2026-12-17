-- ROLLBACK of 20261217140000_presence_flex_membership_guard.sql
-- Restores public.post_attendance_presence to its 20261003104000 body: the flex branch
-- records 'unavailable' with no distance and performs no match lookup or membership check.
-- Only for use if the guard has to be withdrawn.

CREATE OR REPLACE FUNCTION public.post_attendance_presence(
  _session_id uuid,
  _flex_match_id uuid,
  _lat float8,
  _lng float8,
  _accuracy_m float8,
  _platform text,
  _device_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_sess    public.sessions%ROWTYPE;
  v_recent  integer;
  v_distance_m integer;
  v_accuracy_m integer;
  v_geo     text;
  v_hash    text;
  v_geofence integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF _session_id IS NULL AND _flex_match_id IS NULL THEN
    RAISE EXCEPTION 'invalid_target' USING ERRCODE = '22023';
  END IF;
  IF _lat IS NULL OR _lng IS NULL THEN
    RAISE EXCEPTION 'invalid_coordinates' USING ERRCODE = '22023';
  END IF;

  -- Rate limit: 12 pings / minute / user.
  SELECT count(*) INTO v_recent
    FROM public.attendance_presence
   WHERE user_id = v_actor
     AND created_at > now() - interval '1 minute';
  IF v_recent >= 12 THEN
    RAISE EXCEPTION 'presence_rate_limited' USING ERRCODE = '22023';
  END IF;

  v_accuracy_m := round(COALESCE(_accuracy_m, 0))::integer;

  IF _session_id IS NOT NULL THEN
    SELECT * INTO v_sess FROM public.sessions WHERE id = _session_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'session_not_found' USING ERRCODE = 'P0002';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.session_participants
       WHERE session_id = _session_id AND user_id = v_actor
    ) THEN
      RAISE EXCEPTION 'not_a_participant' USING ERRCODE = '42501';
    END IF;
    v_geofence := COALESCE(v_sess.geofence_m, 150);
    IF v_sess.lat IS NULL OR v_sess.lng IS NULL THEN
      v_geo := 'unavailable';
      v_distance_m := NULL;
    ELSE
      v_distance_m := round(public.geo_distance_m(_lat, _lng, v_sess.lat, v_sess.lng))::integer;
      IF v_accuracy_m > 150 THEN
        v_geo := 'low_accuracy';
      ELSIF (v_distance_m - LEAST(v_accuracy_m, 100)) <= v_geofence THEN
        v_geo := 'in';
      ELSIF v_distance_m <= 2 * v_geofence THEN
        v_geo := 'near';
      ELSE
        v_geo := 'far';
      END IF;
    END IF;
  ELSE
    v_geo := 'unavailable';
    v_distance_m := NULL;
  END IF;

  v_hash := public.attendance_device_hash(_device_id);

  INSERT INTO public.attendance_presence
    (session_id, flex_match_id, user_id, device_hash, distance_m, accuracy_m, platform)
  VALUES
    (_session_id, _flex_match_id, v_actor, v_hash, v_distance_m, v_accuracy_m, _platform);

  IF v_hash IS NOT NULL THEN
    INSERT INTO public.user_devices(user_id, device_hash, platform)
    VALUES (v_actor, v_hash, _platform)
    ON CONFLICT (user_id, device_hash)
    DO UPDATE SET last_seen = now(), platform = EXCLUDED.platform;
  END IF;

  RETURN jsonb_build_object('geo_result', v_geo, 'distance_m', v_distance_m);
END;
$$;

REVOKE ALL ON FUNCTION public.post_attendance_presence(uuid, uuid, float8, float8, float8, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_attendance_presence(uuid, uuid, float8, float8, float8, text, text)
  TO authenticated;
