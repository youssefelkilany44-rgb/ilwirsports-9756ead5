-- Dynamic catalog visibility + coordinated flagship rename.
--
-- Replaces the hardcoded `slug = 'ilwir-home-kit'` launch-lock in
-- store.functions.ts with a `catalog_visible` flag, so the owner can add future
-- products cleanly WITHOUT leaking today's archived / reward / dupe rows into
-- the public catalog. This migration + the matching code change must ship
-- together (apply this to prod BEFORE publishing the app — the new store query
-- references catalog_visible and would error against a DB without the column).
--
-- One-shot migration. The reveal step is written idempotently (matches either
-- slug) so a re-run cannot leave the flagship hidden.

alter table public.products
  add column if not exists catalog_visible boolean not null default true;

-- Preserve the single-hub launch lock exactly: hide every existing product from
-- the public catalog. Digital XP Power-Ups stay visible through the
-- product_kind = 'power_up' branch in store.functions.ts regardless of this flag,
-- so they are intentionally left untouched here.
update public.products
  set catalog_visible = false
  where product_kind is distinct from 'power_up';

-- Coordinated rename of the flagship jersey, and reveal it in the catalog.
-- Idempotent: matches the old or the new slug.
update public.products
  set slug = 'ilwir-obsidian-energy',
      title = 'ILWIR Obsidian Energy',
      catalog_visible = true
  where slug in ('ilwir-home-kit', 'ilwir-obsidian-energy');
