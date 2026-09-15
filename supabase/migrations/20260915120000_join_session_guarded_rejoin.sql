-- Forward repair for the live participant guard rejecting a legitimate left -> rejoin.
-- Only the canonical join RPC may authorize this transition, after its eligibility
-- checks and session capacity row lock. Direct participant PATCH stays denied.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $migration$
DECLARE
  join_source text := pg_get_functiondef('public.join_session(uuid)'::regprocedure);
  guard_source text := pg_get_functiondef('public.guard_session_participant_update()'::regprocedure);
BEGIN
  IF position('gender_restriction' IN join_source) > 0 THEN
    RAISE EXCEPTION 'Apply current-schema join repair before guarded rejoin';
  END IF;
  IF position('ilwir.join_authorized' IN join_source) = 0 THEN
    IF join_source !~ 'INSERT INTO public\.session_participants' OR
       join_source !~ 'RETURN _status;' THEN
      RAISE EXCEPTION 'join_session contract changed; manual review required';
    END IF;
    join_source := regexp_replace(join_source, 'INSERT INTO public\.session_participants',
      'PERFORM set_config(''ilwir.join_authorized'', _session_id::text || '':'' || _uid::text, true); INSERT INTO public.session_participants');
    join_source := regexp_replace(join_source, 'RETURN _status;',
      'PERFORM set_config(''ilwir.join_authorized'', '''', true); RETURN _status;');
    EXECUTE join_source;
  END IF;
  IF position('ilwir.join_authorized' IN guard_source) = 0 THEN
    IF guard_source !~ 'IF NEW\.status IS DISTINCT FROM OLD\.status THEN' THEN
      RAISE EXCEPTION 'participant guard contract changed; manual review required';
    END IF;
    guard_source := replace(guard_source,
      'IF NEW.status IS DISTINCT FROM OLD.status THEN',
      $guard$IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Earlier protected-field checks remain authoritative. This grant cannot
    -- change attendance, payment, identity, or a kicked moderation decision.
    IF OLD.status = 'left'::public.participant_status
       AND NEW.status IN ('joined'::public.participant_status, 'waitlist'::public.participant_status)
       AND OLD.user_id = actor
       AND current_setting('ilwir.join_authorized', true) = OLD.session_id::text || ':' || actor::text
    THEN
      RETURN NEW;
    END IF;$guard$);
    EXECUTE guard_source;
  END IF;
END
$migration$;
NOTIFY pgrst, 'reload schema';
COMMIT;
