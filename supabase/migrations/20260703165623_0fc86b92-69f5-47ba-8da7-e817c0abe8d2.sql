CREATE OR REPLACE FUNCTION public.create_session_with_host_participant(
  _title text,
  _description text DEFAULT NULL,
  _sport_id uuid DEFAULT NULL,
  _club_id uuid DEFAULT NULL,
  _start_at timestamptz DEFAULT NULL,
  _end_at timestamptz DEFAULT NULL,
  _venue_name text DEFAULT NULL,
  _venue_address text DEFAULT NULL,
  _venue_type text DEFAULT 'outdoor',
  _lat double precision DEFAULT NULL,
  _lng double precision DEFAULT NULL,
  _capacity integer DEFAULT 10,
  _fee_cents integer DEFAULT 0,
  _currency text DEFAULT 'MYR',
  _visibility public.session_visibility DEFAULT 'public',
  _access text DEFAULT 'open',
  _min_skill public.skill_level DEFAULT NULL,
  _recurrence_rule text DEFAULT NULL,
  _game_template text DEFAULT NULL,
  _min_games_per_team integer DEFAULT NULL,
  _include_host boolean DEFAULT true,
  _gender text DEFAULT NULL,
  _play_format text DEFAULT NULL,
  _photographer boolean DEFAULT false,
  _payment_qr_url text DEFAULT NULL,
  _payment_qr_verified boolean DEFAULT false,
  _sport_settings jsonb DEFAULT '{}'::jsonb
)
RETURNS public.sessions
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_session public.sessions;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.sessions (
    title,
    description,
    sport_id,
    club_id,
    start_at,
    end_at,
    venue_name,
    venue_address,
    venue_type,
    lat,
    lng,
    capacity,
    fee_cents,
    currency,
    visibility,
    access,
    min_skill,
    recurrence_rule,
    game_template,
    min_games_per_team,
    include_host,
    gender,
    play_format,
    photographer,
    payment_qr_url,
    payment_qr_verified,
    sport_settings,
    host_id
  ) VALUES (
    _title,
    _description,
    _sport_id,
    _club_id,
    _start_at,
    _end_at,
    _venue_name,
    _venue_address,
    COALESCE(_venue_type, 'outdoor'),
    _lat,
    _lng,
    COALESCE(_capacity, 10),
    COALESCE(_fee_cents, 0),
    COALESCE(_currency, 'MYR'),
    COALESCE(_visibility, 'public'::public.session_visibility),
    COALESCE(_access, 'open'),
    _min_skill,
    _recurrence_rule,
    _game_template,
    _min_games_per_team,
    COALESCE(_include_host, true),
    _gender,
    _play_format,
    COALESCE(_photographer, false),
    _payment_qr_url,
    COALESCE(_payment_qr_verified, false),
    COALESCE(_sport_settings, '{}'::jsonb),
    v_user_id
  )
  RETURNING * INTO v_session;

  INSERT INTO public.session_participants(session_id, user_id, status)
  VALUES (v_session.id, v_user_id, 'joined'::public.participant_status);

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.create_session_with_host_participant(
  text,
  text,
  uuid,
  uuid,
  timestamptz,
  timestamptz,
  text,
  text,
  text,
  double precision,
  double precision,
  integer,
  integer,
  text,
  public.session_visibility,
  text,
  public.skill_level,
  text,
  text,
  integer,
  boolean,
  text,
  text,
  boolean,
  text,
  boolean,
  jsonb
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_session_with_host_participant(
  text,
  text,
  uuid,
  uuid,
  timestamptz,
  timestamptz,
  text,
  text,
  text,
  double precision,
  double precision,
  integer,
  integer,
  text,
  public.session_visibility,
  text,
  public.skill_level,
  text,
  text,
  integer,
  boolean,
  text,
  text,
  boolean,
  text,
  boolean,
  jsonb
) TO authenticated;