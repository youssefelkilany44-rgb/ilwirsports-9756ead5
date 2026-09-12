-- Append-only forward migration adding paid_at timestamp to public.orders
-- Supports store-today daily revenue and SLA calculations
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_orders_paid_at ON public.orders(paid_at) WHERE paid_at IS NOT NULL;
COMMENT ON COLUMN public.orders.paid_at IS 'Timestamp when order payment was confirmed';
