ALTER TABLE public.club_memberships
  ADD COLUMN IF NOT EXISTS amount_cents integer NULL,
  ADD COLUMN IF NOT EXISTS currency text NULL DEFAULT 'MYR',
  ADD COLUMN IF NOT EXISTS payment_url text NULL;