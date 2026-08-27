-- Record which payment environment each order was created in.
--
-- Until now a sandbox order and a live order were byte-identical in the
-- database. HITPAY_MODE only chose which host checkout POSTed to; nothing about
-- the environment was persisted. Once live keys are enabled, every existing
-- test order sits in the same list as real customer orders with nothing to tell
-- them apart. Fulfilling a test order ships goods nobody paid for.
--
-- Safe to run more than once.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_mode text;

-- Backfill: every order that exists at this point was created against the
-- sandbox, because live keys have never been enabled on this deployment.
-- Scoped to NULL so a re-run cannot overwrite a real value.
UPDATE public.orders
   SET payment_mode = 'sandbox'
 WHERE payment_mode IS NULL;

-- Only two environments are meaningful. NULL stays legal so a row inserted by
-- an older build is recorded as "unrecorded" rather than mislabelled as a test:
-- NULL IN (...) yields NULL and a CHECK passes on NULL.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'orders_payment_mode_check'
       AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_payment_mode_check
      CHECK (payment_mode IS NULL OR payment_mode IN ('live', 'sandbox'));
  END IF;
END $$;

-- New orders default to the safe value. The application overwrites this with
-- the environment actually resolved at checkout; if that write is ever lost,
-- an order reads as a test rather than as real money.
ALTER TABLE public.orders
  ALTER COLUMN payment_mode SET DEFAULT 'sandbox';

-- Admin lists filter on this constantly once the store is live.
CREATE INDEX IF NOT EXISTS orders_payment_mode_idx
  ON public.orders (payment_mode);
