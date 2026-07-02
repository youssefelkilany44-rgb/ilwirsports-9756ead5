CREATE OR REPLACE FUNCTION public.verify_error_pipeline(_label text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _deleted integer;
  _lbl text := COALESCE(_label, 'verify-' || substr(gen_random_uuid()::text,1,8));
BEGIN
  INSERT INTO public.client_error_occurrences (
    dedupe_key, user_id, browser_instance_hash, route, source, message,
    user_agent_summary, context, occurred_at
  ) VALUES (
    'verify::' || _lbl, NULL, 'verify', '/admin/errors', 'verify-pipeline',
    'pipeline verification (auto-deleted)', 'verify',
    jsonb_build_object('verification_label', _lbl), now()
  );

  DELETE FROM public.client_error_occurrences
    WHERE context->>'verification_label' = _lbl;
  GET DIAGNOSTICS _deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'label', _lbl,
    'inserted', 1,
    'deleted', _deleted,
    'verified_at', now()
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_error_pipeline(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_error_pipeline(text) TO service_role;
