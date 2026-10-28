BEGIN;
SET LOCAL lock_timeout = '8s';
-- =============================================================================
-- 20261028100000 — WhatsApp review links: consent record + outbound log (026 T050)
-- =============================================================================
--
-- The chain this table pair serves is OFF by default and stays off until the
-- owner links the WhatsApp Business connector (026 T057) and the
-- `WHATSAPP_REVIEW_LINKS` capability is switched on. This migration creates the
-- two records that chain needs and nothing else:
--
--   whatsapp_preferences — one row per player. `opted_in` is the only lawful
--     basis for a message, so it defaults to false and the consent instant is
--     stamped by a trigger, never by the client. Opting out sets the flag to
--     false; it does not delete the row, so the consent trail survives.
--
--   whatsapp_message_log — what we actually sent. Names a player, so no client
--     role may read it: RLS is on with zero policies and every grant is revoked
--     from anon/authenticated. `UNIQUE (user_id, session_id, template)` is what
--     makes a retried dispatch a no-op instead of a second message.
--
-- `prune_whatsapp_message_log()` keeps the log inside a 90-day horizon. It is
-- not scheduled here — the owner's cron decides when it runs.
--
-- Deliberately NOT in this migration: any change to `session_participants`, any
-- phone column, and any grant to a client role on the log.
--
-- Forward-only and re-runnable (IF NOT EXISTS + CREATE OR REPLACE + DROP POLICY
-- IF EXISTS).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Consent
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  opted_in boolean NOT NULL DEFAULT false,
  opted_in_at timestamptz
);

COMMENT ON TABLE public.whatsapp_preferences IS
  'Per-player consent for WhatsApp session messages. Absent row or opted_in = false means no message may be sent.';

ALTER TABLE public.whatsapp_preferences ENABLE ROW LEVEL SECURITY;

-- The consent instant is the record WhatsApp policy asks for, so the client
-- cannot set it. Turning the flag on stamps now(); turning it off clears it;
-- re-saving an already-on row keeps the original instant.
CREATE OR REPLACE FUNCTION public.whatsapp_preferences_stamp_opt_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.opted_in IS TRUE THEN
    IF TG_OP = 'INSERT' OR OLD.opted_in IS DISTINCT FROM TRUE THEN
      NEW.opted_in_at := now();
    ELSE
      NEW.opted_in_at := OLD.opted_in_at;
    END IF;
  ELSE
    NEW.opted_in_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_whatsapp_preferences_stamp_opt_in ON public.whatsapp_preferences;
CREATE TRIGGER trg_whatsapp_preferences_stamp_opt_in
  BEFORE INSERT OR UPDATE ON public.whatsapp_preferences
  FOR EACH ROW EXECUTE FUNCTION public.whatsapp_preferences_stamp_opt_in();

DROP POLICY IF EXISTS "whatsapp preferences read own" ON public.whatsapp_preferences;
CREATE POLICY "whatsapp preferences read own" ON public.whatsapp_preferences
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "whatsapp preferences insert own" ON public.whatsapp_preferences;
CREATE POLICY "whatsapp preferences insert own" ON public.whatsapp_preferences
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "whatsapp preferences update own" ON public.whatsapp_preferences;
CREATE POLICY "whatsapp preferences update own" ON public.whatsapp_preferences
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Policies without grants fail closed with "permission denied"; the reverse
-- (grants without policies) leaks. Both are stated here on purpose.
REVOKE ALL ON public.whatsapp_preferences FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.whatsapp_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_preferences TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Outbound log
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_message_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  session_id uuid,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  template text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.whatsapp_message_log IS
  'One row per outbound WhatsApp message. Service-role only: it names the recipient. Unique per (user, session, template) so a retry never sends twice.';

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_message_log_dedupe_idx
  ON public.whatsapp_message_log (user_id, session_id, template);

-- Supports the monthly-cap count and the 90-day prune.
CREATE INDEX IF NOT EXISTS whatsapp_message_log_created_at_idx
  ON public.whatsapp_message_log (created_at);

ALTER TABLE public.whatsapp_message_log ENABLE ROW LEVEL SECURITY;
-- No policies by design. RLS on + no policy = nobody but BYPASSRLS reads it.

REVOKE ALL ON public.whatsapp_message_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.whatsapp_message_log TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Retention
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prune_whatsapp_message_log()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _removed integer;
BEGIN
  DELETE FROM public.whatsapp_message_log
   WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS _removed = ROW_COUNT;
  RETURN _removed;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_whatsapp_message_log() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_whatsapp_message_log() TO service_role;

COMMIT;
