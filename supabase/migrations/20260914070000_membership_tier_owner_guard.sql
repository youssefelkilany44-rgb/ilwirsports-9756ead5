-- ============================================================================
-- `get_active_membership_tier` must only resolve the CALLER'S OWN tier.
--
-- THE REMAINING GAP THIS CLOSES
--
-- 20260914060000 revoked `anon` from this function, which stopped anonymous
-- visitors enumerating user ids to read paid tiers. It deliberately did NOT
-- touch `authenticated`, because the application calls this RPC with the
-- caller's own token, and membership resolution failing closed is what stops a
-- paid member being treated as Free.
--
-- That left a real gap — stated in that migration rather than hidden: the
-- function takes the user id as an ARGUMENT and never checks it against the
-- caller, so ANY signed-in member could pass somebody else's id and read their
-- tier. Membership tier is customer intelligence: it tells you who is paying.
--
-- THE FIX
--
-- A caller may only resolve their own tier. service_role (auth.uid() IS NULL) is
-- trusted, matching the shape already used by `reserve_order_stock`:
--
--     if _uid is not null and _owner <> _uid then raise exception 'NOT_ORDER_OWNER';
--
-- This is a guard, not a semantic change: every legitimate call site already
-- passes the caller's own id, so nothing that works today stops working.
--
-- VERIFIED CALL SITES — all pass the caller's own identity (checked 2026-09-14
-- before writing this; none passes another user's id):
--   src/lib/membership.functions.ts:56, :94          userId from verified JWT claims
--   src/lib/membership-lifecycle.functions.ts:54     userId from requireSupabaseAuth
--   src/lib/mcp/tools/get-my-profile.ts:32           ctx.getUserId()
--   src/lib/mcp/tools/get-my-progress.ts:25          userId
--   src/lib/mcp/tools/get-my-profile-summary.ts:30   uid
--
-- Admin surfaces do NOT use this RPC for other users: `admin_list_memberships`
-- carries its own `has_role(auth.uid(), 'admin')` gate, and `resolveMembershipTiers`
-- (src/lib/membership-tiers.ts) queries the memberships table directly rather
-- than going through here. So no staff path is broken by this guard.
--
-- FAILURE BEHAVIOUR — fails CLOSED, which is the point
--   Raising surfaces to callers as an error, and every caller already handles
--   errors by refusing to grant anything:
--     resolveActiveMembershipTier -> { ok: false, reason }   (never a silent Free)
--     getMyMembership             -> MEMBERSHIP_UNAVAILABLE  (tier: null, ok: false)
--     requireTier                 -> throws
--     MCP tools                   -> error result
--   A rejected cross-user read therefore degrades to "membership unavailable",
--   never to "Free".
--
-- WHY THIS IS A PLAIN `create or replace` AND NOT WRAPPED IN A DO BLOCK
--   `create or replace function` both creates and replaces, so no existence
--   guard is needed. Wrapping it in `do $$ ... execute $fn$ ... $body$ ... $$`
--   would nest dollar-quote tags for no benefit and add a way for the quoting to
--   be wrong. Simpler is safer here.
--
-- SAFETY
--   * Behaviour-preserving for every existing caller. Reads exactly the single
--     row it already read; writes nothing.
--   * Idempotent — safe to run repeatedly.
--   * Reversible: re-run the 20260616175913 definition to drop the guard.
--   * Signature and return type are unchanged, so grants carry over. They are
--     re-asserted below only to make the intended privilege state explicit.
--
-- VERIFY AFTER APPLYING
--   As authenticated user A calling with B's uuid -> must raise
--   NOT_MEMBERSHIP_OWNER. Calling with A's own uuid -> must return A's tier
--   exactly as before. As service_role -> either id must still resolve.
-- ============================================================================

create or replace function public.get_active_membership_tier(_user_id uuid)
returns membership_tier
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  _tier membership_tier;
begin
  -- A caller may only resolve their OWN tier. service_role (auth.uid() is null)
  -- is trusted — same shape as reserve_order_stock's ownership check.
  if auth.uid() is not null and _user_id is distinct from auth.uid() then
    raise exception 'NOT_MEMBERSHIP_OWNER';
  end if;

  select tier into _tier
    from public.memberships
   where user_id = _user_id
     and status in ('active', 'cancelled')
     and (period_end is null or period_end > now())
   order by case tier
              when 'elite' then 4
              when 'pro'   then 3
              when 'plus'  then 2
              else 1
            end desc,
            period_end desc nulls last
   limit 1;

  return _tier;
end;
$$;

-- anon stays revoked (20260914060000). `authenticated` must remain: the app
-- calls this with the caller's own token, and membership resolution failing
-- closed is load-bearing.
revoke execute on function public.get_active_membership_tier(uuid) from anon;
grant execute on function public.get_active_membership_tier(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
