ALTER TABLE public.shipping_rates ADD COLUMN IF NOT EXISTS label text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shipping_rate_id uuid;