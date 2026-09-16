-- OWNER-GATED. Do not apply without explicit owner authorization.
-- NOT a supabase migration. Do not put this in supabase/migrations.
-- Do NOT DELETE any products. Historic orders/variants/audit stay intact.
--
-- Live mismatch (PROVEN_LIVE 2026-09-16):
--   VISIBLE should be: House Jersey — Obsidian + Momentum + Ascend + Relentless
--   Currently published: Obsidian Energy + Momentum + Ascend + Relentless
--   House Jersey — Obsidian is archived.
--
-- Apply once, then SELECT to verify row counts before COMMIT.

BEGIN;

-- 1) Unarchive + publish the one physical launch product.
UPDATE public.products
SET
  status = 'published',
  is_active = true,
  archived_at = NULL,
  catalog_visible = true
WHERE id = '2bbdf75a-d8b6-475d-92b5-7c9f6ab4e92b'
  AND slug = 'ilwir-house-jersey-obsidian'
  AND product_kind = 'physical';

-- 2) Archive Obsidian Energy. Do not delete.
UPDATE public.products
SET
  status = 'archived',
  is_active = false,
  archived_at = COALESCE(archived_at, now()),
  catalog_visible = false
WHERE id = 'fcab8016-5601-4470-92fe-851983087dfb'
  AND slug = 'ilwir-obsidian-energy'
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
--   '2bbdf75a-d8b6-475d-92b5-7c9f6ab4e92b',
--   'fcab8016-5601-4470-92fe-851983087dfb',
--   'caaa35cb-5b47-430b-954a-8806807fa64a',
--   'eb2b627f-fadf-46e5-9692-81752ccaea8a',
--   '18bf34c7-7f67-4fa5-a441-c554d8d2fefc'
-- );

COMMIT;
