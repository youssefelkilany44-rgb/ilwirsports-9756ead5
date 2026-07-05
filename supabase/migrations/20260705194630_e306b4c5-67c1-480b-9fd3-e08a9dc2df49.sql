
-- Guest checkout: allow user_id to be NULL for guest orders, add guest fields.
ALTER TABLE public.orders
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS guest_email text,
  ADD COLUMN IF NOT EXISTS guest_token uuid,
  ADD COLUMN IF NOT EXISTS guest_expires_at timestamptz;

-- Sanity: every order has an owner OR a guest email.
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_owner_or_guest_chk;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_owner_or_guest_chk
  CHECK (user_id IS NOT NULL OR guest_email IS NOT NULL);

-- Fast lookup by guest token (receipt page) and by guest email (webhook linkage).
CREATE UNIQUE INDEX IF NOT EXISTS orders_guest_token_uniq
  ON public.orders (guest_token) WHERE guest_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_guest_email_idx
  ON public.orders (guest_email) WHERE guest_email IS NOT NULL;
