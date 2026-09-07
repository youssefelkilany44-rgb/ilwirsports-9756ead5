-- ILWIR — public storefront: let guests (anon) read PUBLISHED catalogue rows.
--
-- WHY: the public storefront (`listProducts` in src/lib/store.functions.ts) reads
-- through the publishable/anon key server-side, and guest PDP/share/SEO paths do
-- the same. Migration 20260815072840 recreated policy "products read" as
-- FOR SELECT TO authenticated ONLY, so anon silently receives ZERO rows: /store
-- renders its brand shell with no products and no error (RLS filters silently).
-- Prod evidence 2026-09-07: anon REST on products -> 200 [] while the
-- service_role sitemap lists ilwir-obsidian-energy + 3 XP power-ups.
--
-- SCOPE: rows only — published, active, non-archived, non-draft, released,
-- and catalogue-surfaced (catalog_visible OR power_up, exactly matching the
-- listProducts query filters). No write grants. Column exposure is safe:
-- products carries no cost/supplier/PII columns (prices, titles, media only),
-- and server readers project explicit safe columns regardless.
-- Precedent: "product variants public read" / "product images public read"
-- (FIX_pdp_public_variant_reads.sql) use the same published-row shape.
--
-- HOW: owner runs this in Lovable Cloud -> SQL editor (agents never touch prod).
-- Safe + idempotent (DROP POLICY IF EXISTS first). End with schema reload.

drop policy if exists "products public read" on public.products;

create policy "products public read" on public.products
  for select to anon
  using (
    is_active = true
    and status = 'published'::store_entity_status
    and archived_at is null
    and draft_of is null
    and (publish_at is null or publish_at <= now())
    and (catalog_visible = true or product_kind = 'power_up')
  );

notify pgrst, 'reload schema';
