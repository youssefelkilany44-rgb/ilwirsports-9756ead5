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
    stack = excluded.stack,
    route = excluded.route,
    user_agent = excluded.user_agent,
    context = excluded.context,
    user_id = coalesce(excluded.user_id, client_errors.user_id),
    session_id = coalesce(excluded.session_id, client_errors.session_id)
  returning id into _id;
  return _id;
end;
$function$;

GRANT EXECUTE ON FUNCTION public.report_client_error(text, text, text, text, text, text, jsonb, text) TO anon, authenticated;