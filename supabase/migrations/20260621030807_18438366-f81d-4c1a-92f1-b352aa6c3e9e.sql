
CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO public.app_secrets (key, value)
VALUES ('payout_pii_key', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS payout_bank_name TEXT,
  ADD COLUMN IF NOT EXISTS payout_holder_name TEXT,
  ADD COLUMN IF NOT EXISTS payout_bank_account_encrypted BYTEA,
  ADD COLUMN IF NOT EXISTS payout_bank_account_last4 TEXT,
  ADD COLUMN IF NOT EXISTS payout_bank_verified_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.set_payout_bank_account(
  _user_id UUID, _bank_name TEXT, _holder_name TEXT, _account TEXT
) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key TEXT; v_last4 TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;
  IF auth.uid() <> _user_id AND NOT public.has_role(auth.uid(),'admin'::app_role) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  IF _account IS NULL OR length(trim(_account)) < 4 THEN RAISE EXCEPTION 'invalid account'; END IF;
  SELECT value INTO v_key FROM public.app_secrets WHERE key='payout_pii_key';
  v_last4 := right(regexp_replace(_account,'[^0-9]','','g'),4);
  UPDATE public.profiles
  SET payout_bank_name=_bank_name, payout_holder_name=_holder_name,
      payout_bank_account_encrypted=pgp_sym_encrypt(_account,v_key),
      payout_bank_account_last4=v_last4, payout_bank_verified_at=NULL
  WHERE id=_user_id;
END $$;
REVOKE ALL ON FUNCTION public.set_payout_bank_account(UUID,TEXT,TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_payout_bank_account(UUID,TEXT,TEXT,TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_payout_bank_account(_user_id UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key TEXT; v_blob BYTEA;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;
  IF NOT public.has_role(auth.uid(),'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT value INTO v_key FROM public.app_secrets WHERE key='payout_pii_key';
  SELECT payout_bank_account_encrypted INTO v_blob FROM public.profiles WHERE id=_user_id;
  IF v_blob IS NULL THEN RETURN NULL; END IF;
  RETURN pgp_sym_decrypt(v_blob,v_key);
END $$;
REVOKE ALL ON FUNCTION public.get_payout_bank_account(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_payout_bank_account(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_payout_bank(_user_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.profiles SET payout_bank_verified_at=now()
  WHERE id=_user_id AND payout_bank_account_encrypted IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.verify_payout_bank(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_payout_bank(UUID) TO authenticated;

REVOKE SELECT (payout_bank_account_encrypted) ON public.profiles FROM authenticated, anon;

ALTER TABLE public.leagues ADD COLUMN IF NOT EXISTS commission_rate_bps INT;
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS commission_rate_bps INT;
UPDATE public.leagues SET commission_rate_bps=1000 WHERE organizer_user_id IS NOT NULL AND commission_rate_bps IS NULL;
UPDATE public.tournaments SET commission_rate_bps=1000 WHERE organizer_user_id IS NOT NULL AND commission_rate_bps IS NULL;

ALTER TABLE public.tournament_registrations
  ADD COLUMN IF NOT EXISTS organizer_user_id UUID,
  ADD COLUMN IF NOT EXISTS commission_rate_bps_snapshot INT,
  ADD COLUMN IF NOT EXISTS commission_cents INT,
  ADD COLUMN IF NOT EXISTS net_to_organizer_cents INT;

CREATE INDEX IF NOT EXISTS idx_treg_organizer_confirmed
  ON public.tournament_registrations(organizer_user_id, updated_at DESC)
  WHERE status = 'confirmed';

CREATE OR REPLACE FUNCTION public.tg_treg_snapshot_commission()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org UUID; v_rate INT;
BEGIN
  IF TG_OP='INSERT' THEN
    SELECT organizer_user_id, COALESCE(commission_rate_bps,0) INTO v_org,v_rate
    FROM public.tournaments WHERE id=NEW.tournament_id;
    NEW.organizer_user_id := v_org;
    NEW.commission_rate_bps_snapshot := v_rate;
    NEW.commission_cents := FLOOR(COALESCE(NEW.amount_cents,0)*v_rate/10000.0)::INT;
    NEW.net_to_organizer_cents := COALESCE(NEW.amount_cents,0) - COALESCE(NEW.commission_cents,0);
    RETURN NEW;
  ELSIF TG_OP='UPDATE' THEN
    NEW.organizer_user_id := OLD.organizer_user_id;
    NEW.commission_rate_bps_snapshot := OLD.commission_rate_bps_snapshot;
    NEW.commission_cents := OLD.commission_cents;
    NEW.net_to_organizer_cents := OLD.net_to_organizer_cents;
    RETURN NEW;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_treg_snapshot_commission ON public.tournament_registrations;
CREATE TRIGGER trg_treg_snapshot_commission
BEFORE INSERT OR UPDATE ON public.tournament_registrations
FOR EACH ROW EXECUTE FUNCTION public.tg_treg_snapshot_commission();

DO $$ BEGIN
  CREATE TYPE public.organizer_payout_status AS ENUM ('pending','in_progress','paid','failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.organizer_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  gross_cents INT NOT NULL DEFAULT 0,
  commission_cents INT NOT NULL DEFAULT 0,
  net_cents INT NOT NULL DEFAULT 0,
  order_count INT NOT NULL DEFAULT 0,
  status public.organizer_payout_status NOT NULL DEFAULT 'pending',
  hitpay_payout_id TEXT,
  paid_at TIMESTAMPTZ,
  paid_by UUID REFERENCES public.profiles(id),
  failed_reason TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organizer_user_id, period_start, period_end)
);
CREATE INDEX IF NOT EXISTS idx_organizer_payouts_org_end ON public.organizer_payouts(organizer_user_id, period_end DESC);
CREATE INDEX IF NOT EXISTS idx_organizer_payouts_status_end ON public.organizer_payouts(status, period_end DESC);

GRANT SELECT, INSERT, UPDATE ON public.organizer_payouts TO authenticated;
GRANT ALL ON public.organizer_payouts TO service_role;

ALTER TABLE public.organizer_payouts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "organizer_select_own" ON public.organizer_payouts FOR SELECT TO authenticated
  USING (organizer_user_id = auth.uid());
CREATE POLICY "admin_all_payouts" ON public.organizer_payouts FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(),'admin'::app_role));

CREATE OR REPLACE FUNCTION public.tg_organizer_payouts_set_updated()
RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at:=now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_organizer_payouts_updated ON public.organizer_payouts;
CREATE TRIGGER trg_organizer_payouts_updated BEFORE UPDATE ON public.organizer_payouts
FOR EACH ROW EXECUTE FUNCTION public.tg_organizer_payouts_set_updated();

CREATE OR REPLACE VIEW public.organizer_earnings WITH (security_invoker = on) AS
WITH paid_entries AS (
  SELECT organizer_user_id,
    SUM(COALESCE(amount_cents,0))::BIGINT AS lifetime_gross,
    SUM(COALESCE(commission_cents,0))::BIGINT AS lifetime_commission,
    SUM(COALESCE(net_to_organizer_cents,0))::BIGINT AS lifetime_net,
    COUNT(*)::INT AS lifetime_orders
  FROM public.tournament_registrations
  WHERE status='confirmed' AND organizer_user_id IS NOT NULL
  GROUP BY organizer_user_id
),
payout_agg AS (
  SELECT organizer_user_id,
    SUM(CASE WHEN status='paid' THEN net_cents ELSE 0 END)::BIGINT AS paid_out_cents,
    SUM(CASE WHEN status='pending' THEN net_cents ELSE 0 END)::BIGINT AS pending_payout_cents,
    SUM(CASE WHEN status='in_progress' THEN net_cents ELSE 0 END)::BIGINT AS in_flight_cents
  FROM public.organizer_payouts GROUP BY organizer_user_id
)
SELECT COALESCE(e.organizer_user_id,p.organizer_user_id) AS organizer_user_id,
  COALESCE(e.lifetime_gross,0) AS lifetime_gross,
  COALESCE(e.lifetime_commission,0) AS lifetime_commission,
  COALESCE(e.lifetime_net,0) AS lifetime_net,
  COALESCE(e.lifetime_orders,0) AS lifetime_orders,
  COALESCE(p.paid_out_cents,0) AS paid_out_cents,
  COALESCE(p.pending_payout_cents,0) AS pending_payout_cents,
  COALESCE(p.in_flight_cents,0) AS in_flight_cents,
  GREATEST(COALESCE(e.lifetime_net,0)-COALESCE(p.paid_out_cents,0)-COALESCE(p.pending_payout_cents,0)-COALESCE(p.in_flight_cents,0),0) AS unbatched_net_cents
FROM paid_entries e FULL OUTER JOIN payout_agg p USING (organizer_user_id);

GRANT SELECT ON public.organizer_earnings TO authenticated;

INSERT INTO public.app_secrets (key,value) VALUES ('min_payout_cents','5000') ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_organizer_payout_ready(_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id=_user_id
      AND payout_bank_name IS NOT NULL
      AND payout_holder_name IS NOT NULL
      AND payout_bank_account_encrypted IS NOT NULL
      AND payout_bank_verified_at IS NOT NULL
  )
$$;
GRANT EXECUTE ON FUNCTION public.is_organizer_payout_ready(UUID) TO authenticated;
