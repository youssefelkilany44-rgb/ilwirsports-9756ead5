-- LES step 3 fix: the guest WhatsApp order RPC (les_create_whatsapp_order_v1,
-- migration 20261209120000) writes orders.payment_method, but no earlier
-- migration ever added that column to public.orders (only league_teams has
-- one), so every order create failed with 42703 column "payment_method" of
-- relation "orders" does not exist. Existing ILWIR rows keep NULL, which is
-- accurate: their rail is recorded elsewhere (payment_mode covers
-- live/sandbox; HitPay rows live in payments).
--
-- Applied manually via the Lovable SQL editor (project
-- 30f83fcd-12f5-4c50-9ee3-df47d5332543) on 2026-12-09; this file records the
-- change. Idempotent.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method text;
