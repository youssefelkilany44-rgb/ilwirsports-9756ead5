-- QR Trust Gate: expiration + scan audit
ALTER TABLE public.flex_matches
  ADD COLUMN IF NOT EXISTS qr_token_expires_at TIMESTAMPTZ DEFAULT NULL;

CREATE TABLE IF NOT EXISTS public.flex_match_scan_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.flex_matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('a','b')),
  outcome TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.flex_match_scan_audit TO authenticated;
GRANT ALL ON public.flex_match_scan_audit TO service_role;

ALTER TABLE public.flex_match_scan_audit ENABLE ROW LEVEL SECURITY;

-- Participants can read their own audit rows
CREATE POLICY "scan_audit_select_participant"
  ON public.flex_match_scan_audit
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Only service role writes (server fn uses RLS-bypass via supabaseAdmin OR auth context inserts own row)
CREATE POLICY "scan_audit_insert_self"
  ON public.flex_match_scan_audit
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE INDEX IF NOT EXISTS flex_match_scan_audit_match_idx ON public.flex_match_scan_audit(match_id, created_at DESC);