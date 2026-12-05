-- Security hardening: report_client_error must never overwrite first-seen
-- forensics on a dedupe conflict.
--
-- The function is executable by anon (public error ingestion), and callers
-- influence the dedupe key. Previously ON CONFLICT replaced stack, route,
-- user_agent, context and session_id with the caller's values, so anyone
-- could overwrite the forensic record of another client's error group by
-- replaying its dedupe key. Keep first-seen forensics; a conflict now only
-- bumps the occurrence counter and last_seen_at, and still backfills
-- user_id once an authenticated caller reports the same error.

CREATE OR REPLACE FUNCTION public.report_client_error(
  _source text, _message text, _stack text DEFAULT NULL::text,
  _route text DEFAULT NULL::text, _user_agent text DEFAULT NULL::text,
  _session_id text DEFAULT NULL::text, _context jsonb DEFAULT '{}'::jsonb,
  _dedupe_key text DEFAULT NULL::text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare _id uuid;
begin
  insert into public.client_errors (
    user_id, session_id, route, source, message, stack, user_agent, context,
    dedupe_key, occurrences, first_seen_at, last_seen_at
  ) values (
    auth.uid(), _session_id, _route, _source,
    left(coalesce(_message,''), 2000),
    left(coalesce(_stack,''), 8000),
    _user_agent, coalesce(_context, '{}'::jsonb),
    coalesce(_dedupe_key,
      coalesce(_source,'unknown') || '::' || substr(coalesce(_message,''),1,200)),
    1, now(), now()
  )
  on conflict (dedupe_key) do update set
    occurrences = client_errors.occurrences + 1,
    last_seen_at = now(),
    -- additive only: attach the reporting user once known; never replace
    -- first-seen stack/route/user_agent/context/session_id.
    user_id = coalesce(client_errors.user_id, excluded.user_id),
    session_id = coalesce(client_errors.session_id, excluded.session_id)
  returning id into _id;
  return _id;
end;
$function$;

GRANT EXECUTE ON FUNCTION public.report_client_error(text, text, text, text, text, text, jsonb, text) TO anon, authenticated;
