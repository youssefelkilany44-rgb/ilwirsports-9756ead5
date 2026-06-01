
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Server-side HMAC secret for signing premium invite URLs
CREATE TABLE IF NOT EXISTS public.app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;

INSERT INTO public.app_secrets (key, value)
VALUES ('invite_hmac_secret', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (key) DO NOTHING;

-- Premium short invite codes
CREATE TABLE IF NOT EXISTS public.invite_short_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE,
  signature TEXT NOT NULL,
  session_id UUID REFERENCES public.sessions(id) ON DELETE CASCADE,
  club_id UUID,
  kind TEXT NOT NULL DEFAULT 'session' CHECK (kind IN ('session','club','referral','generic')),
  expires_at TIMESTAMPTZ NOT NULL,
  max_uses INT NOT NULL DEFAULT 50 CHECK (max_uses > 0),
  uses INT NOT NULL DEFAULT 0,
  revoked_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invite_short_codes_session ON public.invite_short_codes(session_id);
CREATE INDEX IF NOT EXISTS idx_invite_short_codes_expires ON public.invite_short_codes(expires_at);

ALTER TABLE public.invite_short_codes ENABLE ROW LEVEL SECURITY;
-- No client policies: all access via server functions using the service role.
