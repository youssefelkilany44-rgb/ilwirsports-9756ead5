
-- ============================================================================
-- PART 1: Harden create_session_with_host_participant as SECURITY DEFINER.
-- Removes the need for authenticated INSERT-on-sessions to be granted broadly.
-- Actor identity is fixed to auth.uid(); caller cannot spoof host_id.
-- ============================================================================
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
  _visibility public.session_visibility DEFAULT 'public'::public.session_visibility,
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
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_session public.sessions;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.sessions (
    title, description, sport_id, club_id, start_at, end_at,
    venue_name, venue_address, venue_type, lat, lng, capacity,
    fee_cents, currency, visibility, access, min_skill,
    recurrence_rule, game_template, min_games_per_team,
    include_host, gender, play_format, photographer,
    payment_qr_url, payment_qr_verified, sport_settings, host_id
  ) VALUES (
    _title, _description, _sport_id, _club_id, _start_at, _end_at,
    _venue_name, _venue_address, COALESCE(_venue_type,'outdoor'), _lat, _lng,
    COALESCE(_capacity,10), COALESCE(_fee_cents,0), COALESCE(_currency,'MYR'),
    COALESCE(_visibility,'public'::public.session_visibility),
    COALESCE(_access,'open'), _min_skill, _recurrence_rule, _game_template,
    _min_games_per_team, COALESCE(_include_host,true), _gender, _play_format,
    COALESCE(_photographer,false), _payment_qr_url,
    COALESCE(_payment_qr_verified,false), COALESCE(_sport_settings,'{}'::jsonb),
    v_user_id
  )
  RETURNING * INTO v_session;

  IF COALESCE(_include_host, true) THEN
    INSERT INTO public.session_participants(session_id, user_id, status)
    VALUES (v_session.id, v_user_id, 'joined'::public.participant_status);
  END IF;

  RETURN v_session;
END;
$function$;

ALTER FUNCTION public.create_session_with_host_participant(
  text, text, uuid, uuid, timestamptz, timestamptz, text, text, text,
  double precision, double precision, integer, integer, text,
  public.session_visibility, text, public.skill_level, text, text, integer,
  boolean, text, text, boolean, text, boolean, jsonb
) OWNER TO postgres;

REVOKE EXECUTE ON FUNCTION public.create_session_with_host_participant(
  text, text, uuid, uuid, timestamptz, timestamptz, text, text, text,
  double precision, double precision, integer, integer, text,
  public.session_visibility, text, public.skill_level, text, text, integer,
  boolean, text, text, boolean, text, boolean, jsonb
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_session_with_host_participant(
  text, text, uuid, uuid, timestamptz, timestamptz, text, text, text,
  double precision, double precision, integer, integer, text,
  public.session_visibility, text, public.skill_level, text, text, integer,
  boolean, text, text, boolean, text, boolean, jsonb
) TO authenticated;

-- ============================================================================
-- PART 2: Remove blanket ALTER DEFAULT PRIVILEGES for future objects.
-- Any new table/sequence/function must be granted explicitly going forward.
-- ============================================================================
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE USAGE, SELECT ON SEQUENCES FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM service_role;

-- ============================================================================
-- PART 3: Re-lock SECURITY DEFINER functions that the blanket EXECUTE grant
-- re-exposed to authenticated. Re-establishes the PR5 lockdown from
-- migration 20260608172613. Three buckets: trigger-only, service-role-only,
-- and user-callable (auth-checked internally).
-- ============================================================================

-- 3a. Trigger-only SECDEF functions: revoke all client execute.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT format('public.%I(%s)', p.proname,
                  pg_get_function_identity_arguments(p.oid)) AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND EXISTS (SELECT 1 FROM pg_trigger t
                   WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END $$;

-- 3b. Service-role-only SECDEF functions: revoke from clients, grant only service_role.
DO $$
DECLARE
  r record;
  service_only text[] := ARRAY[
    '_notif_category_allowed','admin_broadcast_notification','award_xp',
    'check_email_send_failures','create_notification','delete_email',
    'deploy_store_live','enqueue_email','enqueue_notification',
    'gen_participant_reference','move_to_dlq','process_scheduled_store_publishes',
    'process_session_chat_archives','purge_expired_albums','read_email_batch',
    'refresh_venue_signals','rollback_store_version','send_weekly_plan_reminders',
    'storage_collect_orphans','storage_due_for_purge','storage_mark_purged',
    'verification_stats'
  ];
BEGIN
  FOR r IN
    SELECT format('public.%I(%s)', p.proname,
                  pg_get_function_identity_arguments(p.oid)) AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.proname = ANY(service_only)
      AND NOT EXISTS (SELECT 1 FROM pg_trigger t
                       WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

-- 3c. User-callable SECDEF functions: keep out of PUBLIC/anon;
--     authenticated + service_role only (each function still enforces its own
--     auth.uid()/host/admin/participant checks internally).
DO $$
DECLARE
  r record;
  service_only text[] := ARRAY[
    '_notif_category_allowed','admin_broadcast_notification','award_xp',
    'check_email_send_failures','create_notification','delete_email',
    'deploy_store_live','enqueue_email','enqueue_notification',
    'gen_participant_reference','move_to_dlq','process_scheduled_store_publishes',
    'process_session_chat_archives','purge_expired_albums','read_email_batch',
    'refresh_venue_signals','rollback_store_version','send_weekly_plan_reminders',
    'storage_collect_orphans','storage_due_for_purge','storage_mark_purged',
    'verification_stats'
  ];
BEGIN
  FOR r IN
    SELECT format('public.%I(%s)', p.proname,
                  pg_get_function_identity_arguments(p.oid)) AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.proname <> ALL(service_only)
      AND NOT EXISTS (SELECT 1 FROM pg_trigger t
                       WHERE t.tgfoid = p.oid AND NOT t.tgisinternal)
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
  END LOOP;
END $$;

-- ============================================================================
-- PART 4: Final assertion — no SECURITY DEFINER function in public is
-- callable by PUBLIC or anon anymore. Migration fails loudly otherwise.
-- ============================================================================
DO $$
DECLARE
  bad_count int;
  bad_list text;
BEGIN
  SELECT count(*), string_agg(p.proname, ', ')
    INTO bad_count, bad_list
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND (has_function_privilege('public', p.oid, 'EXECUTE')
         OR has_function_privilege('anon',   p.oid, 'EXECUTE'));
  IF bad_count > 0 THEN
    RAISE EXCEPTION 'SECDEF lockdown incomplete: % function(s) still PUBLIC/anon callable: %',
      bad_count, bad_list;
  END IF;
END $$;
