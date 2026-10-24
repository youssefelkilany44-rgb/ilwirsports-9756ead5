-- 022 / Phase C (MCP T025) — a signed-in user may spend THEIR OWN confirm-token nonce.
--
-- host_create_session is a host tool, not a staff tool, so it must not reach for the
-- service role just to record a spent nonce (the T025 invariant: every service-role MCP
-- tool carries a staff guard). This grants authenticated INSERT on the ledger, pinned by
-- RLS to actor_id = auth.uid(). No SELECT, UPDATE or DELETE is granted: a user can never
-- read, change or free a nonce. Nonces are 128-bit random and HMAC-bound to the actor,
-- so a user can only ever "burn" a token of their own.
--
-- Forward-only. Idempotent. No data is read, written or deleted.
SET lock_timeout = '8s';

GRANT INSERT (nonce, actor_id, tool) ON TABLE public.mcp_confirm_token_uses TO authenticated;

DROP POLICY IF EXISTS mcp_confirm_token_uses_own_insert ON public.mcp_confirm_token_uses;
CREATE POLICY mcp_confirm_token_uses_own_insert
  ON public.mcp_confirm_token_uses FOR INSERT TO authenticated
  WITH CHECK (actor_id = (SELECT auth.uid()));
