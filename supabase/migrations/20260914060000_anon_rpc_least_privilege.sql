-- ============================================================================
-- Least privilege: three RPCs are callable by `anon` and must not be.
--
-- FOUND 2026-09-14 by the pre-launch security audit and CONFIRMED LIVE against
-- production (project mvsmlwgemeyhdeaecimf) with an anon publishable key.
-- Every "-> 200" below is an observed response, not a code reading.
--
--   POST /rest/v1/rpc/store_recent_aov_cents              -> 200
--   POST /rest/v1/rpc/store_suggested_gwp_threshold_cents -> 200
--   POST /rest/v1/rpc/get_active_membership_tier          -> 200
--
-- 1 + 2. REVENUE METRICS READABLE BY ANYONE
--
--   `store_recent_aov_cents(integer)` and
--   `store_suggested_gwp_threshold_cents(integer)` compute the store's recent
--   average order value and a derived spend threshold. They are SECURITY
--   DEFINER, and 20260706002700 granted EXECUTE to `anon, authenticated,
--   service_role`. An unauthenticated visitor can therefore read the shop's
--   revenue per order and its inferred customer spend curve — competitive
--   information about a business that has not yet made its first sale.
--
--   Neither function is called by a client. Both call sites go through the
--   service role:
--     src/lib/store-offers.functions.ts:224, :509  supabaseAdmin.rpc(...)
--     src/lib/store-offers.functions.ts:225        supabaseAdmin.rpc(...)
--   so revoking `anon` AND `authenticated` removes no capability the
--   application uses. service_role keeps EXECUTE.
--
-- 3. ANY USER'S MEMBERSHIP TIER READABLE BY ANYONE
--
--   `get_active_membership_tier(uuid)` takes the user id as an ARGUMENT and
--   returns that user's tier. 20260614203132 granted it to `anon,
--   authenticated, service_role`, and 20260910162906 re-granted it to `anon`
--   again in a bare statement with no stated reason.
--
--   Because the caller supplies `_user_id`, an unauthenticated visitor can
--   enumerate user ids and read each one's paid tier — a customer-intelligence
--   leak, and a cross-user read for ordinary members too.
--
--   This migration revokes `anon` ONLY. `authenticated` must stay: the app calls
--   this RPC with the CALLER'S OWN token and relies on it —
--     src/lib/membership.functions.ts:94   (user-scoped client, Bearer token)
--     src/lib/mcp/tools/get-my-profile.ts:32, get-my-progress.ts:25,
--       get-my-profile-summary.ts:30
--   Revoking `authenticated` here would break membership resolution, and
--   membership resolution failing closed is what stops a paid member being
--   treated as Free. Do not do it in this migration.
--
--   REMAINING KNOWN GAP, stated so it is not mistaken for fixed: with
--   `authenticated` retained, a signed-in member can still pass ANOTHER user's
--   id and read their tier. Closing that needs the function body to ignore
--   `_user_id` and resolve `auth.uid()` instead — a behaviour change that must
--   be made deliberately, with the MCP and membership callers re-verified. It is
--   NOT done here.
--
-- SAFETY
--   * REVOKE only. No data is read, written, moved or dropped.
--   * Idempotent and existence-guarded via to_regprocedure, so it cannot fail in
--     an environment that predates any of the three functions.
--   * Reversible: re-grant with the original statements if a caller is found.
--
-- VERIFY AFTER APPLYING
--   Re-run the three anon probes above. All three must return 401 (exists, grant
--   refused) rather than 200. 401 — not 404 — is the pass condition: it proves
--   the function still exists and only the grant changed.
-- ============================================================================

do $$
begin
  if to_regprocedure('public.store_recent_aov_cents(integer)') is not null then
    revoke execute on function public.store_recent_aov_cents(integer) from anon, authenticated;
    grant execute on function public.store_recent_aov_cents(integer) to service_role;
    raise notice 'store_recent_aov_cents: revoked from anon + authenticated';
  end if;

  if to_regprocedure('public.store_suggested_gwp_threshold_cents(integer)') is not null then
    revoke execute on function public.store_suggested_gwp_threshold_cents(integer) from anon, authenticated;
    grant execute on function public.store_suggested_gwp_threshold_cents(integer) to service_role;
    raise notice 'store_suggested_gwp_threshold_cents: revoked from anon + authenticated';
  end if;

  -- anon ONLY — see section 3. `authenticated` is load-bearing for membership.
  if to_regprocedure('public.get_active_membership_tier(uuid)') is not null then
    revoke execute on function public.get_active_membership_tier(uuid) from anon;
    grant execute on function public.get_active_membership_tier(uuid) to authenticated, service_role;
    raise notice 'get_active_membership_tier: revoked from anon only (authenticated retained)';
  end if;
end $$;

notify pgrst, 'reload schema';
