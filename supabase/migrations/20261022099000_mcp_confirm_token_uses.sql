-- 022 / Phase C — single-use MCP confirm-token ledger.
--
-- Each confirm token carries a nonce. The server records the nonce here on first use;
-- the primary key makes a second use of the same nonce fail. Only service_role may
-- touch the table: browser roles hold no privilege and RLS is on with no policies.
--
-- Forward-only. Idempotent (re-runnable). No TRUNCATE, no DELETE. Existing rows are kept.
SET lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.mcp_confirm_token_uses (
  nonce text PRIMARY KEY,
  actor_id uuid NOT NULL,
  tool text NOT NULL,
  used_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mcp_confirm_token_uses IS
  'Single-use MCP confirm tokens: one row per consumed nonce. service_role only; written by the MCP server.';

CREATE INDEX IF NOT EXISTS mcp_confirm_token_uses_used_at_idx
  ON public.mcp_confirm_token_uses (used_at);

ALTER TABLE public.mcp_confirm_token_uses ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.mcp_confirm_token_uses FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.mcp_confirm_token_uses TO service_role;

