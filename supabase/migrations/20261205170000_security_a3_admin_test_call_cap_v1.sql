-- Security batch A3 (idempotent). Apply via the Lovable SQL editor; Lovable does not auto-apply migrations.
-- Admin test calls cost money. The 5-per-24h cap was a count then insert in app code, so
-- parallel requests could all pass the count, and admins could write the table directly
-- (insert extra rows, or edit created_at / admin_id on existing rows to dodge the count).
-- 1. Reservation is now one atomic function (per-admin advisory lock, count, insert).
-- 2. Direct writes by signed-in users are removed; the server uses service_role.

CREATE OR REPLACE FUNCTION public.reserve_admin_test_call(
  _admin_id uuid,
  _phone text,
  _voice text,
  _max integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent integer;
  v_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('admin_test_call:' || _admin_id::text, 0));
  SELECT count(*) INTO v_recent
  FROM public.admin_test_calls
  WHERE admin_id = _admin_id
    AND created_at >= now() - interval '24 hours';
  IF v_recent >= _max THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.admin_test_calls (admin_id, phone, voice, status)
  VALUES (_admin_id, _phone, _voice, 'calling')
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_admin_test_call(uuid, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_admin_test_call(uuid, text, text, integer) TO service_role;

DROP POLICY IF EXISTS "admin_test_calls admin insert" ON public.admin_test_calls;
DROP POLICY IF EXISTS "admin_test_calls admin update" ON public.admin_test_calls;
REVOKE INSERT, UPDATE, DELETE ON public.admin_test_calls FROM authenticated, anon;
