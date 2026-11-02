-- R028-28. Run as one transaction with migration tracking and the deployment
-- lock plan. No data is rewritten. Do not apply the historical owner guard by
-- itself: membership triggers can run with a different user's auth.uid().
--
-- The three pre-existing function bodies must match either the inspected live
-- version or, for the getter only, the repository's historical guarded version.
-- This deliberately fails on unreviewed drift instead of overwriting it. The
-- two trusted callers are changed only at their resolver call and retain their
-- ownership, ACLs, attributes and every other statement.

SET LOCAL lock_timeout = '8s';

DO $$
DECLARE
  v_proc record;
BEGIN
  IF pg_catalog.to_regprocedure('public._internal_membership_tier(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'MEMBERSHIP_TIER_INTERNAL_NAME_CONFLICT';
  END IF;

  FOR v_proc IN
    SELECT p.oid::pg_catalog.regprocedure AS signature, p.prosrc, p.prosecdef,
           pg_catalog.pg_get_userbyid(p.proowner) AS owner_name
      FROM pg_catalog.pg_proc p
     WHERE p.oid IN (
       pg_catalog.to_regprocedure('public.get_active_membership_tier(uuid)'),
       pg_catalog.to_regprocedure('public.sync_profile_display_tier(uuid)'),
       pg_catalog.to_regprocedure('public.award_golden_session_tier_bonus(uuid,uuid,integer)')
     )
  LOOP
    IF NOT v_proc.prosecdef OR v_proc.owner_name <> current_user THEN
      RAISE EXCEPTION 'MEMBERSHIP_TIER_FUNCTION_OWNER_OR_SECURITY_DRIFT: %', v_proc.signature;
    END IF;
    IF v_proc.signature = 'public.get_active_membership_tier(uuid)'::pg_catalog.regprocedure THEN
      IF pg_catalog.md5(v_proc.prosrc) NOT IN (
        'ebf9c42fa726ffcc008bcad14e76a4fb', -- live/repository original
        'ab1fa8d4c60abaafa771706725b82a59'  -- historical guard
      ) THEN
        RAISE EXCEPTION 'MEMBERSHIP_TIER_GETTER_SOURCE_DRIFT';
      END IF;
    ELSIF v_proc.signature = 'public.sync_profile_display_tier(uuid)'::pg_catalog.regprocedure THEN
      IF pg_catalog.md5(v_proc.prosrc) <> 'd8fd63af84ca3663e6ec617f9c89ad92' THEN
        RAISE EXCEPTION 'MEMBERSHIP_TIER_SYNC_SOURCE_DRIFT';
      END IF;
    ELSIF pg_catalog.md5(v_proc.prosrc) <> '97c9145e68a571189b418cf5329c1684' THEN
      RAISE EXCEPTION 'MEMBERSHIP_TIER_REWARD_SOURCE_DRIFT';
    END IF;
  END LOOP;
  IF pg_catalog.to_regprocedure('public.get_active_membership_tier(uuid)') IS NULL OR
     pg_catalog.to_regprocedure('public.sync_profile_display_tier(uuid)') IS NULL OR
     pg_catalog.to_regprocedure('public.award_golden_session_tier_bonus(uuid,uuid,integer)') IS NULL THEN
    RAISE EXCEPTION 'MEMBERSHIP_TIER_REQUIRED_FUNCTION_MISSING';
  END IF;
END $$;

-- SECURITY INVOKER: only the owning definer functions can execute this helper.
-- A public schema name does not make it executable by PUBLIC or API roles.
CREATE FUNCTION public._internal_membership_tier(_user_id uuid)
RETURNS public.membership_tier
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT tier FROM public.memberships
   WHERE user_id = _user_id
     AND status IN ('active','cancelled')
     AND (period_end IS NULL OR period_end > now())
   ORDER BY CASE tier WHEN 'elite' THEN 4 WHEN 'pro' THEN 3 WHEN 'plus' THEN 2 ELSE 1 END DESC,
            period_end DESC NULLS LAST
   LIMIT 1
$$;

REVOKE ALL ON FUNCTION public._internal_membership_tier(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_active_membership_tier(_user_id uuid)
RETURNS public.membership_tier
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  -- In a definer function current_user is the owner. The role setting retains
  -- PostgREST's actual SET ROLE; JWT claims alone are not service authority.
  -- Direct service_role logins have role=none and session_user=service_role.
  IF pg_catalog.current_setting('role', true) = 'service_role' OR
     (pg_catalog.current_setting('role', true) = 'none' AND session_user = 'service_role') THEN
    RETURN public._internal_membership_tier(_user_id);
  END IF;
  IF auth.uid() IS NULL OR _user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'NOT_MEMBERSHIP_OWNER' USING ERRCODE = '42501';
  END IF;
  RETURN public._internal_membership_tier(_user_id);
END $$;

REVOKE ALL ON FUNCTION public.get_active_membership_tier(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_active_membership_tier(uuid) TO authenticated, service_role;

DO $$
DECLARE
  v_fn pg_catalog.regprocedure;
  v_definition text;
  v_original text := 'public.get_active_membership_tier(';
  v_replacement text := 'public._internal_membership_tier(';
BEGIN
  FOR v_fn IN SELECT unnest(ARRAY[
    'public.sync_profile_display_tier(uuid)'::pg_catalog.regprocedure,
    'public.award_golden_session_tier_bonus(uuid,uuid,integer)'::pg_catalog.regprocedure
  ]) LOOP
    v_definition := pg_catalog.pg_get_functiondef(v_fn);
    IF (pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_original, '')))
       <> pg_catalog.length(v_original) THEN
      RAISE EXCEPTION 'MEMBERSHIP_TIER_CALLSITE_DRIFT: %', v_fn;
    END IF;
    EXECUTE pg_catalog.replace(v_definition, v_original, v_replacement);
  END LOOP;
END $$;

-- Reassert the service-only callable boundaries of both trusted definer APIs.
REVOKE ALL ON FUNCTION public.sync_profile_display_tier(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.award_golden_session_tier_bonus(uuid,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_profile_display_tier(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.award_golden_session_tier_bonus(uuid,uuid,integer) TO service_role;

-- REVOKE of a direct grant cannot remove an inherited role grant. Abort the
-- transaction if those inherited privileges would leave a client able to call
-- an unchecked internal or privileged function.
DO $$
DECLARE
  v_role text;
  v_fn text;
  v_proc pg_catalog.regprocedure;
BEGIN
  -- CREATE FUNCTION can inherit default ACL entries for arbitrary named roles;
  -- CREATE OR REPLACE also preserves pre-existing named grants. Reject those
  -- instead of silently leaving another callable privilege behind.
  FOR v_proc IN SELECT unnest(ARRAY[
    'public._internal_membership_tier(uuid)'::pg_catalog.regprocedure,
    'public.get_active_membership_tier(uuid)'::pg_catalog.regprocedure,
    'public.sync_profile_display_tier(uuid)'::pg_catalog.regprocedure,
    'public.award_golden_session_tier_bonus(uuid,uuid,integer)'::pg_catalog.regprocedure
  ]) LOOP
    IF EXISTS (
      SELECT 1
        FROM pg_catalog.pg_proc p,
             LATERAL pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
       WHERE p.oid = v_proc
         AND a.privilege_type = 'EXECUTE'
         AND a.grantee <> p.proowner
         AND NOT (v_proc <> 'public._internal_membership_tier(uuid)'::pg_catalog.regprocedure
                  AND a.grantee = 'service_role'::pg_catalog.regrole::oid)
         AND NOT (v_proc = 'public.get_active_membership_tier(uuid)'::pg_catalog.regprocedure
                  AND a.grantee = 'authenticated'::pg_catalog.regrole::oid)
    ) THEN
      RAISE EXCEPTION 'MEMBERSHIP_TIER_UNEXPECTED_NAMED_EXECUTE: %', v_proc;
    END IF;
  END LOOP;
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF pg_catalog.has_function_privilege(v_role, 'public._internal_membership_tier(uuid)', 'EXECUTE') THEN
      RAISE EXCEPTION 'MEMBERSHIP_TIER_INTERNAL_INHERITED_EXECUTE: %', v_role;
    END IF;
  END LOOP;
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH v_fn IN ARRAY ARRAY[
      'public.sync_profile_display_tier(uuid)',
      'public.award_golden_session_tier_bonus(uuid,uuid,integer)'
    ] LOOP
      IF pg_catalog.has_function_privilege(v_role, v_fn, 'EXECUTE') THEN
        RAISE EXCEPTION 'MEMBERSHIP_TIER_TRUSTED_CALLER_INHERITED_EXECUTE: %, %', v_role, v_fn;
      END IF;
    END LOOP;
  END LOOP;
  IF pg_catalog.has_function_privilege('anon', 'public.get_active_membership_tier(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'MEMBERSHIP_TIER_ANON_INHERITED_EXECUTE';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
