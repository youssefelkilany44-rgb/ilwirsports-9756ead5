-- ============================================================================
-- order_entitlements: server-owned fulfilment binding for paid competition
-- entry (P1-1: customer notes must never be fulfilment authority).
--
-- PROBLEM
--   `orders.notes` is customer-controlled (orders.functions.ts accepts a free
--   `notes` field and persists it via createQuotedOrder). The HitPay webhook
--   treated a notes prefix as fulfilment authority:
--     * `flex_entry:<seasonId>:<division>` -> INSERT into flex_players
--     * `league_entry:<teamId>` / `tournament_entry:<regId>` -> confirm
--   A customer could therefore buy a cheap cart product, write a forged tag in
--   the notes field, pay the CART total, and receive a league/tournament
--   entitlement the payment never priced. The amount check binds to the
--   purchased cart (priorPayment.amount_cents), not to the domain fee named in
--   the tag — so all existing webhook gates pass on a forged order.
--
-- DESIGN (immutable server-created binding)
--   * `order_entitlements`: exactly one row per order (UNIQUE order_id),
--     written ONLY by the trusted server checkout writers
--     (startEntryCheckout + the flex entry checkout) at order creation time.
--     It records kind + target + payer + authoritative price/currency +
--     lifecycle state. The webhook consumes ONLY this table.
--   * Customer `notes` remain display / customer-service text. They carry no
--     fulfilment authority of any kind.
--   * RLS: enabled, NO client policies (same shape as
--     attendance_qr_challenges). Only service_role and the SECURITY DEFINER
--     writers below touch this table.
--   * Immutability: a BEFORE trigger allows service_role to flip
--     pending -> fulfilled and NOTHING ELSE. price/target/payer are
--     write-once. Mirrors guard_commerce_quote (COMMERCE_QUOTE_IMMUTABLE).
--   * user_id is deliberately NOT an FK to auth.users: Supabase owns that
--     schema and disposable-Postgres verification must be able to exercise
--     the table without it. The value is written by trusted server code and
--     matched against the paid order's user_id at fulfilment time.
--   * No backfill from notes: any automated backfill would reify the exact
--     attack this file closes (older rows cannot prove server origin). Orders
--     paid before this migration that still need competition fulfilment are a
--     manual reconciliation case: an operator inserts the binding row via
--     service_role, then the webhook retry fulfils from it.
--
-- FORWARD-ONLY. Additive. No destructive statements. No enum changes.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.order_entitlements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('flex_entry', 'league_entry', 'tournament_entry')),
  target_id     uuid NOT NULL,
  division_code text NULL,
  user_id       uuid NOT NULL,
  amount_cents  integer NOT NULL CHECK (amount_cents > 0),
  currency      text NOT NULL,
  state         text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'fulfilled')),
  fulfilled_at  timestamptz NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS order_entitlements_user_idx
  ON public.order_entitlements(user_id);
CREATE INDEX IF NOT EXISTS order_entitlements_target_idx
  ON public.order_entitlements(kind, target_id);

ALTER TABLE public.order_entitlements ENABLE ROW LEVEL SECURITY;
-- Deliberately NO policies for anon/authenticated: only service_role and the
-- SECURITY DEFINER checkout writers below may read or write this table. A
-- customer who could write here could mint their own entitlement.
-- (Supabase pre-creates anon/authenticated/service_role; the IF-guarded DO
-- keeps this file appliable on bare Postgres for verification.)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.order_entitlements FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.order_entitlements FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON public.order_entitlements TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Write-once guard. service_role may flip pending -> fulfilled; every
--    other mutation of a protected field is rejected. Non-service callers
--    cannot touch the table at all (there is no policy for them).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_order_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- INSERT: state must start pending, fulfilled_at must be NULL. The checkout
  -- writers always use service_role, so any other role reaching here is a
  -- policy/grant defect — refuse.
  IF TG_OP = 'INSERT' THEN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'ORDER_ENTITLEMENT_SERVER_ONLY' USING ERRCODE = '42501';
    END IF;
    IF NEW.state <> 'pending' OR NEW.fulfilled_at IS NOT NULL THEN
      RAISE EXCEPTION 'ORDER_ENTITLEMENT_BAD_INITIAL_STATE' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE: the ONLY legal transition is pending -> fulfilled, and only
  -- service_role may perform it. Price / target / payer / order are frozen.
  IF TG_OP = 'UPDATE' THEN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'ORDER_ENTITLEMENT_SERVER_ONLY' USING ERRCODE = '42501';
    END IF;
    IF OLD.kind IS DISTINCT FROM NEW.kind
       OR OLD.target_id IS DISTINCT FROM NEW.target_id
       OR OLD.division_code IS DISTINCT FROM NEW.division_code
       OR OLD.user_id IS DISTINCT FROM NEW.user_id
       OR OLD.order_id IS DISTINCT FROM NEW.order_id
       OR OLD.amount_cents IS DISTINCT FROM NEW.amount_cents
       OR OLD.currency IS DISTINCT FROM NEW.currency
       OR OLD.created_at IS DISTINCT FROM NEW.created_at THEN
      RAISE EXCEPTION 'ORDER_ENTITLEMENT_IMMUTABLE' USING ERRCODE = '22023';
    END IF;
    IF NOT (OLD.state = 'pending' AND NEW.state = 'fulfilled') THEN
      RAISE EXCEPTION 'ORDER_ENTITLEMENT_BAD_TRANSITION' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  -- DELETE: never.
  RAISE EXCEPTION 'ORDER_ENTITLEMENT_IMMUTABLE' USING ERRCODE = '22023';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_order_entitlement ON public.order_entitlements;
CREATE TRIGGER trg_guard_order_entitlement
  BEFORE INSERT OR UPDATE OR DELETE ON public.order_entitlements
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_entitlement();

-- ---------------------------------------------------------------------------
-- 3. fulfil_order_entitlement: CAS-claim the binding for one paid order.
--    Returns the binding row iff THIS caller won the pending -> fulfilled
--    race. Concurrent deliveries converge to one winner; the losers get
--    ok=false + already_fulfilled and must skip all entitlement writes.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fulfil_order_entitlement(_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.order_entitlements%ROWTYPE;
BEGIN
  IF _order_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_order');
  END IF;
  SELECT * INTO _row
    FROM public.order_entitlements
   WHERE order_id = _order_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_binding');
  END IF;
  IF _row.state = 'fulfilled' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_fulfilled',
      'kind', _row.kind, 'target_id', _row.target_id);
  END IF;
  UPDATE public.order_entitlements
     SET state = 'fulfilled', fulfilled_at = now()
   WHERE id = _row.id AND state = 'pending';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_fulfilled',
      'kind', _row.kind, 'target_id', _row.target_id);
  END IF;
  RETURN jsonb_build_object('ok', true,
    'kind', _row.kind, 'target_id', _row.target_id,
    'division_code', _row.division_code, 'user_id', _row.user_id,
    'amount_cents', _row.amount_cents, 'currency', _row.currency);
END;
$$;

REVOKE ALL ON FUNCTION public.fulfil_order_entitlement(uuid) FROM PUBLIC;
-- (Supabase pre-creates anon/authenticated/service_role; the IF-guarded DO
-- keeps this file appliable on bare Postgres for verification.)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.fulfil_order_entitlement(uuid) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.fulfil_order_entitlement(uuid) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.fulfil_order_entitlement(uuid) TO service_role;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- POST-APPLY VERIFICATION
--
--   -- a. RLS on, no client policies
--   SELECT relrowsecurity FROM pg_class WHERE relname = 'order_entitlements'; -- t
--   SELECT count(*) FROM pg_policies WHERE tablename = 'order_entitlements';  -- 0
--
--   -- b. no binding -> no claim
--   SELECT public.fulfil_order_entitlement(gen_random_uuid());  -- no_binding
--
--   -- c. double claim converges to one winner
--   -- (insert a test row via service_role, claim twice)
--   -- 1st: ok=true   2nd: ok=false already_fulfilled
--
--   -- d. frozen fields reject mutation (run as service_role):
--   -- UPDATE public.order_entitlements SET amount_cents = 1 ... -> ORDER_ENTITLEMENT_IMMUTABLE
--
-- ROLLBACK: DROP TRIGGER trg_guard_order_entitlement ON public.order_entitlements;
--           DROP FUNCTION public.fulfil_order_entitlement(uuid);
--           DROP FUNCTION public.guard_order_entitlement();
--           DROP TABLE public.order_entitlements;
--           (Then revert the writer + webhook code that references it.)
-- ---------------------------------------------------------------------------
