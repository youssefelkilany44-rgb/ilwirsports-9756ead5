-- Spec 037 Agent 4: guest shopping-agent carts only. No merchant data,
-- payment credentials, customer profiles, or financial calculations here.
-- Forward only. Run through Agent 5's locked migration window.
SET lock_timeout = '8s';
CREATE TABLE IF NOT EXISTS public.ucp_agent_carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_request_id uuid NOT NULL UNIQUE,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  token_hash text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 10000),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','cancelled')),
  lines jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) <= 20),
  shipping_country text NOT NULL DEFAULT 'Malaysia',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);
CREATE INDEX IF NOT EXISTS ucp_agent_carts_expiry_idx
  ON public.ucp_agent_carts(expires_at);
ALTER TABLE public.ucp_agent_carts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ucp_agent_carts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ucp_agent_carts TO service_role;
COMMENT ON TABLE public.ucp_agent_carts IS
  'UCP buyer-side ephemeral baskets only; access via hashed opaque cart token, no browser role grants, no financial/PII records';
