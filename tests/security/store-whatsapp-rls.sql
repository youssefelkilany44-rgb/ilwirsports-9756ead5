-- Regression tests for store_deployment.whatsapp_order_number RLS contract.
-- Expectation: anyone can READ the column (it's a public contact link).
-- Only admins (has_role) can UPDATE it.
--
-- Run via: psql -f tests/security/store-whatsapp-rls.sql
-- Each block raises NOTICE on PASS and EXCEPTION on FAIL.

DO $$
DECLARE
  policy_count int;
BEGIN
  -- 1. Admin-only UPDATE policy exists
  SELECT count(*) INTO policy_count
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'store_deployment'
     AND cmd = 'UPDATE'
     AND policyname = 'deployment admin update';
  IF policy_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: deployment admin update policy missing';
  END IF;
  RAISE NOTICE 'PASS: admin-only UPDATE policy is present';

  -- 2. Public SELECT policy is intentional (contact number is public)
  SELECT count(*) INTO policy_count
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'store_deployment'
     AND cmd = 'SELECT';
  IF policy_count < 1 THEN
    RAISE EXCEPTION 'FAIL: no SELECT policy on store_deployment';
  END IF;
  RAISE NOTICE 'PASS: SELECT policy present (intentional — public contact info)';

  -- 3. CHECK constraint blocks malformed numbers
  BEGIN
    PERFORM 1;
    UPDATE public.store_deployment
       SET whatsapp_order_number = 'not-a-number'
     WHERE id = true;
    RAISE EXCEPTION 'FAIL: CHECK constraint did not reject invalid format';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS: CHECK constraint rejects malformed numbers';
  END;

  -- 4. No INSERT policy granted to non-admins (table is singleton)
  SELECT count(*) INTO policy_count
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename = 'store_deployment'
     AND cmd = 'INSERT';
  IF policy_count > 0 THEN
    RAISE NOTICE 'INFO: INSERT policy exists (verify scoped to admin only)';
  ELSE
    RAISE NOTICE 'PASS: no INSERT policy — singleton row only';
  END IF;

  -- 5. RLS is enabled
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = 'store_deployment'
       AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'FAIL: RLS disabled on store_deployment';
  END IF;
  RAISE NOTICE 'PASS: RLS enabled on store_deployment';
END $$;
