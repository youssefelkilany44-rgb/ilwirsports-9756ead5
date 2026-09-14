-- ============================================================================
-- Least privilege: restock_order_items must not be callable by `authenticated`
--
-- FINDING (audited 2026-09-14, ILWIR SPORTS release-commerce session)
--
--   public.restock_order_items(_order_id uuid) is SECURITY DEFINER and
--   increments product_variants.stock for every non-preorder line of ANY order.
--   Its body performs exactly two checks:
--       * _already IS NULL            -> raise ORDER_NOT_FOUND
--       * _already IS TRUE            -> return 0 (idempotency latch)
--   There is NO ownership check and NO role check.
--
--   20260824090000 granted EXECUTE to `authenticated` as well as `service_role`.
--   SECURITY DEFINER bypasses RLS, so any logged-in member holding their own
--   JWT can POST /rest/v1/rpc/restock_order_items with an arbitrary order id and
--   inflate sellable stock for every variant on that order. The latch only stops
--   the SAME order being restocked twice; it does not restrict WHO may call it.
--
--   The application never needs this grant: both call sites
--   (src/lib/admin.functions.ts:2227 cancel-with-restock, :3041 refund path)
--   invoke it through supabaseAdmin, i.e. the service role. Revoking
--   `authenticated` therefore removes capability without removing function.
--
--   Verified 2026-09-14 against production (project mvsmlwgemeyhdeaecimf):
--       POST /rest/v1/rpc/restock_order_items  (anon key)  -> HTTP 401
--   401 proves the function EXISTS and is NOT granted to anon. The exposure is
--   specifically the authenticated role, which an anon probe cannot exercise.
--
--   Contrast: reserve_order_stock (also SECURITY DEFINER, also granted to
--   authenticated) DOES guard ownership -- "if _uid is not null and _owner <>
--   _uid then raise NOT_ORDER_OWNER". restock_order_items is the outlier.
--
-- SAFETY
--   * Additive: REVOKE only. No objects created, no data touched, no rows moved.
--   * Idempotent: safe to run repeatedly; guarded by a to_regprocedure existence
--     test so it cannot fail in an environment that predates the restock RPC.
--   * Reversible: re-grant with
--       grant execute on function public.restock_order_items(uuid) to authenticated;
--
-- ROLLBACK NOTE (production SQL authority, section 6 of the release brief)
--   This statement has no data effect. Its only failure mode is leaving staff
--   restock broken, which would present as an RPC permission error in the admin
--   cancel/refund flow. Rollback is a single re-grant; no restore required.
-- ============================================================================

do $$
begin
  if to_regprocedure('public.restock_order_items(uuid)') is not null then
    revoke execute on function public.restock_order_items(uuid) from authenticated;
    raise notice 'restock_order_items: revoked from authenticated (service_role retained)';
  else
    raise notice 'restock_order_items: not present, nothing to revoke';
  end if;
end $$;

-- Belt and braces: ensure the service-role path the app actually uses is intact.
do $$
begin
  if to_regprocedure('public.restock_order_items(uuid)') is not null then
    grant execute on function public.restock_order_items(uuid) to service_role;
  end if;
end $$;

notify pgrst, 'reload schema';
