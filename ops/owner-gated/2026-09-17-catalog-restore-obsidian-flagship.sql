-- OWNER-GATED. Do not apply without explicit owner authorization.
-- NOT a supabase migration. Do not put this in supabase/migrations.
-- Do NOT DELETE any products. Historic orders/variants/audit stay intact.
-- NEVER rewrite old order rows: they keep the product/variant they bought.
--
-- Live mismatch (PROVEN_LIVE 2026-09-17, anon read of store_public_products):
--   VISIBLE now: House Jersey — Obsidian (MYR 120, M/L only, no packages) + 3 power-ups
--   SHOULD BE VISIBLE: ILWIR Obsidian Energy (preorder flagship, MYR 79 stored,
--     Black/Emerald/Gold, Signal Jersey / Match Kit / Complete Player System
--     packages, sizes XS–6XL, 42 historic order lines) + 3 power-ups
-- This SUPERSEDES ops/owner-gated/2026-09-16-catalog-launch-correction.sql,
-- which archived the real flagship by mistake (owner product intent 2026-09-17).
--
-- Apply once, then SELECT to verify row counts before COMMIT.

BEGIN;

-- 1) Restore + publish the real flagship. Do not change price, variants,
--    images, packages, or preorder semantics — restore visibility only.
UPDATE public.products
SET
  status = 'published',
  is_active = true,
  archived_at = NULL,
  catalog_visible = true
WHERE id = 'fcab8016-5601-4470-92fe-851983087dfb'
  AND slug = 'ilwir-obsidian-energy'
  AND product_kind = 'physical';

-- 2) Archive the erroneous placeholder. Do not delete: zero historic order
--    lines reference it today, but the row stays for audit continuity.
UPDATE public.products
SET
  status = 'archived',
  is_active = false,
  archived_at = COALESCE(archived_at, now()),
  catalog_visible = false
WHERE id = '2bbdf75a-d8b6-475d-92b5-7c9f6ab4e92b'
  AND slug = 'ilwir-house-jersey-obsidian'
  AND product_kind = 'physical';

-- 3) Power-ups stay published (no-op if already correct).
UPDATE public.products
SET
  status = 'published',
  is_active = true,
  archived_at = NULL,
  catalog_visible = true
WHERE id IN (
  'caaa35cb-5b47-430b-954a-8806807fa64a', -- Momentum
  'eb2b627f-fadf-46e5-9692-81752ccaea8a', -- Ascend
  '18bf34c7-7f67-4fa5-a441-c554d8d2fefc'  -- Relentless
)
  AND product_kind = 'power_up';

-- Verify before COMMIT:
-- SELECT id, title, slug, status, is_active, catalog_visible, product_kind
-- FROM public.products
-- WHERE id IN (
--   'fcab8016-5601-4470-92fe-851983087dfb',
--   '2bbdf75a-d8b6-475d-92b5-7c9f6ab4e92b',
--   'caaa35cb-5b47-430b-954a-8806807fa64a',
--   'eb2b627f-fadf-46e5-9692-81752ccaea8a',
--   '18bf34c7-7f67-4fa5-a441-c554d8d2fefc'
-- );
-- Expected: obsidian-energy published/visible; house-jersey archived/hidden;
-- 3 power-ups published/visible.

COMMIT;
