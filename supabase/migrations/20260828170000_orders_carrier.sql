-- Orders: record WHO is carrying the parcel, and where the customer can watch it.
--
-- `tracking_number` already existed, but a bare number is not something a
-- customer can act on: they have to know it is a J&T number, find J&T's site and
-- paste it in. Shopify's model is carrier + number -> a clickable tracking link
-- shown in the admin, in the shipping-confirmation email and in the customer's
-- order history. This adds the two columns that model needs.
--
-- `tracking_url` is stored rather than derived: Malaysian couriers do not
-- publish stable deep-link templates, and guessing one ships a link that 404s
-- for the customer. The admin pastes the real link, which is always correct.
--
-- Both nullable, no default, no backfill: existing orders simply have no
-- carrier recorded, which is the truth about them.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS carrier text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS tracking_url text;

-- Keep junk out at the database level. NULL stays legal (most orders never
-- ship); a present value must look like a real https link and a real name.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_tracking_url_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_tracking_url_check
      -- Length is checked with length(), NOT inside the regex: Postgres caps
      -- POSIX repetition counts at 255, and it compiles the pattern lazily, so
      -- `{3,500}` here applies without complaint and then rejects every insert
      -- at runtime. Caught by running this file against postgres:15-alpine.
      CHECK (
        tracking_url IS NULL
        OR (tracking_url ~ '^https?://[^[:space:]]+$' AND length(tracking_url) BETWEEN 12 AND 500)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_carrier_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_carrier_check
      CHECK (carrier IS NULL OR (length(btrim(carrier)) BETWEEN 2 AND 60));
  END IF;
END $$;

COMMENT ON COLUMN public.orders.carrier IS
  'Courier carrying the parcel (J&T Express, Pos Laju, Ninja Van, ...). NULL until the order ships.';
COMMENT ON COLUMN public.orders.tracking_url IS
  'Admin-supplied link the customer can open to watch the parcel. Not derived: MY couriers have no stable deep-link template.';
