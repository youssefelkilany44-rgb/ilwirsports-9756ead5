
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'pending_review';
ALTER TYPE public.payment_provider ADD VALUE IF NOT EXISTS 'duitnow';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'packed';
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'pending_review';
