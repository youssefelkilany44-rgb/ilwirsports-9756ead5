
-- =========================================================================
-- 1. POLL CLOSING + RESULTS
-- =========================================================================
ALTER TABLE public.session_polls
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;

CREATE OR REPLACE VIEW public.session_poll_results AS
SELECT
  p.id              AS poll_id,
  p.session_id,
  p.question,
  p.options,
  p.closes_at,
  p.closed_at,
  COALESCE(v.total, 0) AS total_votes,
  COALESCE(v.counts, '[]'::jsonb) AS counts
FROM public.session_polls p
LEFT JOIN LATERAL (
  SELECT
    count(*) AS total,
    jsonb_agg(jsonb_build_object('option_index', x.option_index, 'votes', x.votes) ORDER BY x.option_index) AS counts
  FROM (
    SELECT option_index, count(*)::int AS votes
    FROM public.session_poll_votes
    WHERE poll_id = p.id
    GROUP BY option_index
  ) x
) v ON true;

GRANT SELECT ON public.session_poll_results TO authenticated;

CREATE OR REPLACE FUNCTION public.close_session_poll(_poll_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _sid uuid;
BEGIN
  SELECT session_id INTO _sid FROM public.session_polls WHERE id = _poll_id;
  IF _sid IS NULL THEN RAISE EXCEPTION 'Poll not found'; END IF;
  IF NOT public.is_session_host(_sid, auth.uid()) THEN
    RAISE EXCEPTION 'Only the host can close this poll';
  END IF;
  UPDATE public.session_polls SET closed_at = now() WHERE id = _poll_id;
END $$;

-- =========================================================================
-- 2. QR PASS — ROTATING NONCES + SCAN ATTEMPT LOG
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.session_qr_nonces (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id   uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL,
  nonce        text NOT NULL UNIQUE,
  issued_at    timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz
);
CREATE INDEX IF NOT EXISTS qr_nonce_session_user_idx
  ON public.session_qr_nonces(session_id, user_id, issued_at DESC);

ALTER TABLE public.session_qr_nonces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qr_nonces read own or host" ON public.session_qr_nonces;
CREATE POLICY "qr_nonces read own or host"
  ON public.session_qr_nonces FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_session_host(session_id, auth.uid()));

CREATE TABLE IF NOT EXISTS public.session_qr_scan_attempts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  scanner_id      uuid NOT NULL,
  target_user_id  uuid,
  nonce           text,
  success         boolean NOT NULL DEFAULT false,
  reason          text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qr_scan_scanner_idx
  ON public.session_qr_scan_attempts(scanner_id, created_at DESC);

ALTER TABLE public.session_qr_scan_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qr_scan_attempts host read" ON public.session_qr_scan_attempts;
CREATE POLICY "qr_scan_attempts host read"
  ON public.session_qr_scan_attempts FOR SELECT TO authenticated
  USING (public.is_session_host(session_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.issue_qr_nonce(_session_id uuid)
RETURNS TABLE(nonce text, issued_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _recent int;
  _new_nonce text;
  _exp timestamptz;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  -- rate limit: max 6 nonces / minute / user / session
  SELECT count(*) INTO _recent
    FROM public.session_qr_nonces
    WHERE user_id = _uid AND session_id = _session_id
      AND issued_at > now() - interval '1 minute';
  IF _recent >= 6 THEN
    RAISE EXCEPTION 'QR refresh rate limit reached. Try again in a moment.';
  END IF;
  _new_nonce := encode(gen_random_bytes(18), 'hex');
  _exp := now() + interval '30 seconds';
  INSERT INTO public.session_qr_nonces(session_id, user_id, nonce, expires_at)
    VALUES (_session_id, _uid, _new_nonce, _exp);
  RETURN QUERY SELECT _new_nonce, now(), _exp;
END $$;

CREATE OR REPLACE FUNCTION public.verify_qr_scan(_session_id uuid, _nonce text, _participant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _attempts int;
  _row record;
  _target_uid uuid;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  -- Scanner rate limit: max 30 attempts / minute
  SELECT count(*) INTO _attempts
    FROM public.session_qr_scan_attempts
    WHERE scanner_id = _uid AND created_at > now() - interval '1 minute';
  IF _attempts >= 30 THEN
    INSERT INTO public.session_qr_scan_attempts(session_id, scanner_id, nonce, success, reason)
      VALUES (_session_id, _uid, _nonce, false, 'rate_limited');
    RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
  END IF;

  -- Resolve participant -> user
  SELECT user_id INTO _target_uid
    FROM public.session_participants
    WHERE id = _participant_id AND session_id = _session_id;

  -- Lock the nonce row to prevent double-consume
  SELECT * INTO _row FROM public.session_qr_nonces
    WHERE nonce = _nonce
      AND session_id = _session_id
      AND (_target_uid IS NULL OR user_id = _target_uid)
    FOR UPDATE SKIP LOCKED;

  IF _row IS NULL THEN
    INSERT INTO public.session_qr_scan_attempts(session_id, scanner_id, target_user_id, nonce, success, reason)
      VALUES (_session_id, _uid, _target_uid, _nonce, false, 'invalid_nonce');
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_nonce');
  END IF;
  IF _row.consumed_at IS NOT NULL THEN
    INSERT INTO public.session_qr_scan_attempts(session_id, scanner_id, target_user_id, nonce, success, reason)
      VALUES (_session_id, _uid, _target_uid, _nonce, false, 'already_consumed');
    RETURN jsonb_build_object('ok', false, 'reason', 'already_consumed');
  END IF;
  IF _row.expires_at < now() THEN
    INSERT INTO public.session_qr_scan_attempts(session_id, scanner_id, target_user_id, nonce, success, reason)
      VALUES (_session_id, _uid, _target_uid, _nonce, false, 'expired');
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;

  UPDATE public.session_qr_nonces SET consumed_at = now() WHERE id = _row.id;
  INSERT INTO public.session_qr_scan_attempts(session_id, scanner_id, target_user_id, nonce, success, reason)
    VALUES (_session_id, _uid, _target_uid, _nonce, true, 'ok');

  RETURN jsonb_build_object('ok', true, 'user_id', _target_uid);
END $$;

-- =========================================================================
-- 3. PAYMENT THREAD MODERATION
-- =========================================================================
ALTER TABLE public.payment_messages
  ADD COLUMN IF NOT EXISTS hidden_at     timestamptz,
  ADD COLUMN IF NOT EXISTS hidden_by     uuid,
  ADD COLUMN IF NOT EXISTS hidden_reason text;

-- allow host to soft-hide messages
DROP POLICY IF EXISTS "pm host hide" ON public.payment_messages;
CREATE POLICY "pm host hide" ON public.payment_messages
  FOR UPDATE TO authenticated
  USING (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.is_session_host(session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role));

CREATE TABLE IF NOT EXISTS public.payment_message_reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id   uuid NOT NULL REFERENCES public.payment_messages(id) ON DELETE CASCADE,
  reporter_id  uuid NOT NULL,
  reason       text NOT NULL,
  status       text NOT NULL DEFAULT 'open',
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE(message_id, reporter_id)
);
ALTER TABLE public.payment_message_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pmr insert reporter" ON public.payment_message_reports;
CREATE POLICY "pmr insert reporter" ON public.payment_message_reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid() AND NOT public.is_suspended(auth.uid()));

DROP POLICY IF EXISTS "pmr read host or reporter" ON public.payment_message_reports;
CREATE POLICY "pmr read host or reporter" ON public.payment_message_reports
  FOR SELECT TO authenticated
  USING (
    reporter_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.payment_messages m
      WHERE m.id = message_id
        AND (public.is_session_host(m.session_id, auth.uid()) OR public.has_role(auth.uid(), 'admin'::app_role))
    )
  );

-- =========================================================================
-- 4. REFUND / REJECTION FLOW
-- =========================================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'refund_requested'
                  AND enumtypid = 'public.payment_review_status'::regtype) THEN
    ALTER TYPE public.payment_review_status ADD VALUE 'refund_requested';
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'refunded'
                  AND enumtypid = 'public.payment_review_status'::regtype) THEN
    ALTER TYPE public.payment_review_status ADD VALUE 'refunded';
  END IF;
END $$;

ALTER TABLE public.participant_payments
  ADD COLUMN IF NOT EXISTS rejection_reason   text,
  ADD COLUMN IF NOT EXISTS refund_reason      text,
  ADD COLUMN IF NOT EXISTS refund_amount_cents integer,
  ADD COLUMN IF NOT EXISTS refunded_at        timestamptz;

CREATE TABLE IF NOT EXISTS public.payment_refund_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id   uuid NOT NULL REFERENCES public.participant_payments(id) ON DELETE CASCADE,
  action       text NOT NULL,           -- approved | rejected | refund_requested | refunded
  actor_id     uuid NOT NULL,
  note         text,
  amount_cents integer,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_refund_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pre read parties" ON public.payment_refund_events;
CREATE POLICY "pre read parties" ON public.payment_refund_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.participant_payments p
      WHERE p.id = payment_id
        AND (
          p.user_id = auth.uid()
          OR public.is_session_host(p.session_id, auth.uid())
          OR public.has_role(auth.uid(), 'admin'::app_role)
        )
    )
  );

-- =========================================================================
-- 5. REALTIME
-- =========================================================================
DO $$ BEGIN
  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_messages';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_refund_events';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.session_qr_scan_attempts';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
