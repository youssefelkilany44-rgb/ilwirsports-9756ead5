-- 034 R034-08 — explicit player consent for THIS session's host to initiate a
-- manual WhatsApp conversation. Not related to platform review-link opt-in.
-- No changes to session_participants, profiles, or payments.
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE TABLE IF NOT EXISTS public.session_host_whatsapp_consents (
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  host_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  opted_in boolean NOT NULL DEFAULT false,
  opted_in_at timestamptz,
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, user_id)
);
COMMENT ON TABLE public.session_host_whatsapp_consents IS
  'Separate, per-session player permission to disclose their verified phone number to the current session host for manual WhatsApp contact. Absent/false is no permission.';
ALTER TABLE public.session_host_whatsapp_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_host_whatsapp_consents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_host_whatsapp_consents TO service_role;
-- No client RLS policies. All reads/writes go through actor-bound server functions.

CREATE TABLE IF NOT EXISTS public.session_host_whatsapp_contact_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  actor_host_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('whatsapp_contact_opened')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.session_host_whatsapp_contact_audit IS
  'Service-only immutable record of a host accessing an opted-in player WhatsApp contact. Never stores the phone number or message.';
CREATE INDEX IF NOT EXISTS session_host_whatsapp_contact_audit_actor_idx
  ON public.session_host_whatsapp_contact_audit (actor_host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS session_host_whatsapp_contact_audit_session_idx
  ON public.session_host_whatsapp_contact_audit (session_id, created_at DESC);
ALTER TABLE public.session_host_whatsapp_contact_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_host_whatsapp_contact_audit FROM PUBLIC, anon, authenticated;
GRANT INSERT, SELECT ON public.session_host_whatsapp_contact_audit TO service_role;
-- No client policies: even a legitimate player cannot enumerate host contact logs.

COMMIT;
