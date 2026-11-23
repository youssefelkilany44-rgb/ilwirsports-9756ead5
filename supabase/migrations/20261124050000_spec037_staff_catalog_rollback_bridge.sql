-- Spec037 A03 R9: audited service-role-only staff catalog rollback bridge.
-- Predecessor: 20261124030000_spec037_catalog_rollback_inventory_guard.sql.
-- No data is mutated by this migration. Only the already-authorized server
-- process may provide a VERIFIED admin actor; never grant to authenticated.
-- SECURITY NOTE: _actor_user_id is trusted ONLY because EXECUTE is service_role
-- restricted AND the calling TanStack server function verifies the real JWT
-- and rollback permission BEFORE calling through supabaseAdmin.
BEGIN;
SET LOCAL lock_timeout = '8s';
SET LOCAL statement_timeout = '45s';

DO $spec037_staff_bridge_preflight$
BEGIN
  IF pg_catalog.to_regprocedure('public.rollback_store_version(uuid)') IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc p
      WHERE p.oid='public.rollback_store_version(uuid)'::regprocedure
        AND pg_catalog.pg_get_functiondef(p.oid) LIKE '%CATALOG_ROLLBACK_VARIANT_SET_CHANGED%'
    )
    OR NOT pg_catalog.has_function_privilege(
      'service_role','public.rollback_store_version(uuid)','EXECUTE')
    OR pg_catalog.has_function_privilege(
      'authenticated','public.rollback_store_version(uuid)','EXECUTE')
    OR pg_catalog.has_function_privilege(
      'anon','public.rollback_store_version(uuid)','EXECUTE')
  THEN
    RAISE EXCEPTION 'SPEC037_STAFF_BRIDGE_REQUIRES_SAFE_ROLLBACK_R8';
  END IF;
END
$spec037_staff_bridge_preflight$;

CREATE OR REPLACE FUNCTION public.rollback_store_version_as_staff(
  _version_id uuid,
  _actor_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
SET statement_timeout TO '15s'
AS $spec037_staff_bridge$
DECLARE
  _prior_claim_sub text := pg_catalog.current_setting('request.jwt.claim.sub', true);
  _receipt jsonb;
BEGIN
  -- Reject even a direct privileged SQL call lacking a service role JWT.
  -- PostgreSQL EXECUTE is separately limited to service_role below.
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_SERVICE_ROLE_REQUIRED';
  END IF;
  IF _version_id IS NULL OR _actor_user_id IS NULL OR
     public.is_staff(_actor_user_id) IS DISTINCT FROM TRUE OR
     NOT EXISTS (
       SELECT 1 FROM public.user_roles
       WHERE user_id = _actor_user_id
         AND role IN ('admin','super_admin')
     ) THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_ACTOR_NOT_ADMIN';
  END IF;

  -- Scoped to this PostgREST transaction: allow the pre-reviewed R8 function
  -- to see the VERIFIED actor through auth.uid(), and record their identity
  -- in its immutable same-transaction store_audit_log entry.
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', _actor_user_id::text, true);
  BEGIN
    SELECT public.rollback_store_version(_version_id) INTO STRICT _receipt;
  EXCEPTION WHEN OTHERS THEN
    PERFORM pg_catalog.set_config('request.jwt.claim.sub',
      COALESCE(_prior_claim_sub,''), true);
    RAISE;
  END;
  PERFORM pg_catalog.set_config('request.jwt.claim.sub',
    COALESCE(_prior_claim_sub,''), true);

  -- Enforce the same strict JSON boolean contract as the TypeScript
  -- caller. Text "true" must not commit a rollback that the server then
  -- reports as failed after the transaction has already succeeded.
  IF _receipt IS NULL OR (_receipt->'ok') IS DISTINCT FROM 'true'::jsonb
    OR (_receipt->'restored') IS DISTINCT FROM 'true'::jsonb
    OR (_receipt->'inventory_preserved') IS DISTINCT FROM 'true'::jsonb
    OR (_receipt->'variant_set_checked') IS DISTINCT FROM 'true'::jsonb
    OR (_receipt->>'active_version_id') IS DISTINCT FROM _version_id::text THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_RECEIPT_INCOMPLETE';
  END IF;
  RETURN _receipt;
END
$spec037_staff_bridge$;

REVOKE ALL ON FUNCTION public.rollback_store_version_as_staff(uuid,uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_store_version_as_staff(uuid,uuid)
  TO service_role;

DO $spec037_staff_bridge_acl$
BEGIN
  IF NOT pg_catalog.has_function_privilege(
    'service_role','public.rollback_store_version_as_staff(uuid,uuid)','EXECUTE')
    OR pg_catalog.has_function_privilege(
      'authenticated','public.rollback_store_version_as_staff(uuid,uuid)','EXECUTE')
    OR pg_catalog.has_function_privilege(
      'anon','public.rollback_store_version_as_staff(uuid,uuid)','EXECUTE')
    OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc p,
           LATERAL pg_catalog.aclexplode(COALESCE(
             p.proacl, pg_catalog.acldefault('f',p.proowner))) acl
      WHERE p.oid='public.rollback_store_version_as_staff(uuid,uuid)'::regprocedure
        AND acl.privilege_type='EXECUTE'
        AND acl.grantee<>p.proowner
        AND (acl.grantee=0
          OR pg_catalog.pg_get_userbyid(acl.grantee)<>'service_role')
    ) THEN
    RAISE EXCEPTION 'CATALOG_ROLLBACK_STAFF_BRIDGE_ACL_DRIFT';
  END IF;
END
$spec037_staff_bridge_acl$;

COMMENT ON FUNCTION public.rollback_store_version_as_staff(uuid,uuid)
IS 'Spec037 A03: actor-attributed service_role-only bridge to safe R8 catalog rollback. Never grant to authenticated; the server validates the JWT and rollback permission before this RPC.';

COMMIT;
