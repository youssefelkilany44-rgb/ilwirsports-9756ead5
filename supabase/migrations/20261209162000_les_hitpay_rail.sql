-- LES HitPay rail (LES-only): payment-attempt ledger + rail enable.
-- LES attempts live in their own table so the shared orders schema and the
-- frozen ILWIR payment flow stay untouched.
CREATE TABLE IF NOT EXISTS public.les_payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  provider_ref text,
  mode text NOT NULL,
  status text NOT NULL DEFAULT 'creating',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.les_payment_attempts ENABLE ROW LEVEL SECURITY;
-- No policies: service-role only (server functions), never anon/auth access.

-- Yusuf's go-ahead (relayed 2026-12-09): make HitPay active for LES.

-- Flip the rail on LES catalogue rows only (ILWIR untouched).
-- guard_product_rail_authority_v1 requires a transaction-bound row in
-- payment_authority_context_v2 whose request->'rails' equals the new value;
-- Set 01 was applied first (probe), the rest below in one transaction.
-- Actor: store_manager 15e868ab-6df3-472a-8307-a1608f765c25.
BEGIN;
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '95518133-8c75-4f9b-bf88-6b20a9fb123c'::uuid, 'les-hitpay-enable-03', '{"rails":{"whatsapp":true,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":true,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '95518133-8c75-4f9b-bf88-6b20a9fb123c' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'f282f6bf-87fc-4062-ad79-b2034874c8b3'::uuid, 'les-hitpay-enable-04', '{"rails":{"whatsapp":true,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":true,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'f282f6bf-87fc-4062-ad79-b2034874c8b3' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '2b996ad3-0b81-4e6f-9f07-9a204ceacf06'::uuid, 'les-hitpay-enable-05', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '2b996ad3-0b81-4e6f-9f07-9a204ceacf06' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'b049908e-f0d5-45a4-b36e-7f2b8283b428'::uuid, 'les-hitpay-enable-06', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'b049908e-f0d5-45a4-b36e-7f2b8283b428' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'cd86fc01-7561-4b80-ab91-34a0c931e642'::uuid, 'les-hitpay-enable-07', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'cd86fc01-7561-4b80-ab91-34a0c931e642' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '1bb6d932-9b04-40e6-a59a-dd2bc06a07bc'::uuid, 'les-hitpay-enable-08', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '1bb6d932-9b04-40e6-a59a-dd2bc06a07bc' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '4e73cd23-3afb-420d-b324-8ad403d54b44'::uuid, 'les-hitpay-enable-09', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '4e73cd23-3afb-420d-b324-8ad403d54b44' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'a4bf0adc-414d-4396-a92d-f93473b93071'::uuid, 'les-hitpay-enable-10', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'a4bf0adc-414d-4396-a92d-f93473b93071' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'c2ba3c13-0548-4e5c-bf83-d3fadd937131'::uuid, 'les-hitpay-enable-11', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'c2ba3c13-0548-4e5c-bf83-d3fadd937131' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '02a6f077-d88b-4e60-9683-e6144c754622'::uuid, 'les-hitpay-enable-12', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '02a6f077-d88b-4e60-9683-e6144c754622' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'a780d61b-dacb-456e-9684-6e98e7355e4c'::uuid, 'les-hitpay-enable-13', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'a780d61b-dacb-456e-9684-6e98e7355e4c' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '096ddc3b-f362-49a8-81af-193a1919d74f'::uuid, 'les-hitpay-enable-14', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '096ddc3b-f362-49a8-81af-193a1919d74f' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'e44afb2f-b213-4d51-8b63-a4842b6c6cc7'::uuid, 'les-hitpay-enable-15', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'e44afb2f-b213-4d51-8b63-a4842b6c6cc7' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, 'd793b426-258b-478f-90f6-7231c94151ac'::uuid, 'les-hitpay-enable-16', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = 'd793b426-258b-478f-90f6-7231c94151ac' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '2bebea66-c763-4798-9e4f-494912436df1'::uuid, 'les-hitpay-enable-17', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '2bebea66-c763-4798-9e4f-494912436df1' AND store_slug = 'littleegyptshop';
INSERT INTO public.payment_authority_context_v2 (xid, scope, actor, target, operation_key, request) VALUES (txid_current(), 'product', '15e868ab-6df3-472a-8307-a1608f765c25'::uuid, '8aa79db2-c701-4db8-b9e7-cee1def9aa0a'::uuid, 'les-hitpay-enable-18', '{"rails":{"whatsapp":false,"hitpay":true,"duitnow":false}}'::jsonb);
UPDATE public.products SET payment_rails = '{"whatsapp":false,"hitpay":true,"duitnow":false}'::jsonb WHERE id = '8aa79db2-c701-4db8-b9e7-cee1def9aa0a' AND store_slug = 'littleegyptshop';
COMMIT;
