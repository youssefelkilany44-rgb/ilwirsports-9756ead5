// Isolated Postgres semantics test: no external Supabase/HitPay access.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const fixed = "11111111-1111-4111-8111-111111111111";
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
try {
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'store_manager', 'moderator');
    CREATE TYPE public.store_entity_status AS ENUM ('draft', 'scheduled', 'published', 'archived');
    CREATE TABLE public.actor_state (id uuid NOT NULL, role_name public.app_role NOT NULL);
    INSERT INTO public.actor_state VALUES ('${fixed}', 'store_manager');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      'SELECT id FROM public.actor_state LIMIT 1';
    CREATE FUNCTION public.has_role(p_actor uuid, p_role public.app_role)
      RETURNS boolean LANGUAGE sql STABLE AS
      'SELECT EXISTS(SELECT 1 FROM public.actor_state WHERE id = p_actor AND role_name = p_role)';
    CREATE TABLE public.products (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL,
      title text NOT NULL, status public.store_entity_status NOT NULL DEFAULT 'draft',
      publish_at timestamptz
    );
    CREATE TABLE public.product_variants (product_id uuid NOT NULL, sku text, stock integer);
    CREATE TABLE public.product_images (product_id uuid NOT NULL, url text);
    CREATE TABLE public.store_collections (
      id uuid DEFAULT gen_random_uuid(), slug text, title text,
      status public.store_entity_status NOT NULL DEFAULT 'draft', publish_at timestamptz
    );
    CREATE TABLE public.store_homepage_sections (
      id uuid DEFAULT gen_random_uuid(), title text,
      status public.store_entity_status NOT NULL DEFAULT 'draft', publish_at timestamptz
    );
    CREATE TABLE public.product_xp_rules (product_id uuid NOT NULL);
    CREATE TABLE public.discount_codes (id uuid DEFAULT gen_random_uuid());
    CREATE TABLE public.store_versions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), label text,
      notes text, snapshot jsonb, created_by uuid
    );
    CREATE TABLE public.store_deployment (
      id boolean PRIMARY KEY, active_version_id uuid, updated_by uuid, updated_at timestamptz
    );
    CREATE TABLE public.store_audit_log (
      actor uuid, action text, entity text, entity_id uuid, after jsonb
    );
  `);
  const migration = readFileSync("supabase/migrations/20261123120000_spec037_atomic_catalog_release.sql", "utf8");
  await db.exec(migration);
  await db.exec(`
    INSERT INTO public.products (slug,title,status) VALUES
      ('qa-phase-d-free-digital-1011','QA Internal Digital','draft'),
      ('qa-training-tee','QA Internal Tee','draft'),
      ('internal-fixture','QA test-hidden','draft'),
      ('merchant-kit','Release-Ready Kit','draft'),
      ('qa-future','[QA] Scheduled Fixture','scheduled'),
      ('merchant-due','Scheduled Merchant','scheduled');
    UPDATE public.products SET publish_at = now() - interval '1 hour' WHERE status = 'scheduled';
    INSERT INTO public.product_variants(product_id,sku,stock)
      SELECT id, slug, 1 FROM public.products;
    INSERT INTO public.product_images(product_id,url)
      SELECT id, slug || '.png' FROM public.products;
    INSERT INTO public.product_xp_rules(product_id)
      SELECT id FROM public.products;
    INSERT INTO public.store_collections(slug,title,status) VALUES
      ('merchant','Merchant Collection','draft'), ('qa-internal','QA Collection','draft');
    INSERT INTO public.store_homepage_sections(title,status) VALUES
      ('Merchant Hero','draft'), ('[QA] Test Hero','draft');
  `);
  let forbidden = false;
  try { await db.query("SELECT public.deploy_store_live('bad actor', NULL)"); }
  catch (e) { forbidden = String(e).includes("SPEC037_STORE_DEPLOY_FORBIDDEN"); }
  assert(forbidden, "Store manager must not execute deploy RPC");
  assert((await db.query("SELECT count(*)::int AS n FROM public.store_versions")).rows[0].n === 0,
    "Denied RPC must not create a version");
  await db.query("UPDATE public.actor_state SET role_name = 'admin'");
  let invalid = false;
  try { await db.query("SELECT public.deploy_store_live('', NULL)"); }
  catch (e) { invalid = String(e).includes("SPEC037_STORE_DEPLOY_INVALID_METADATA"); }
  assert(invalid, "Empty catalog release label must be rejected");
  const deployment = await db.query("SELECT public.deploy_store_live('Spec037 QA-safe', NULL) AS receipt");
  const receipt = deployment.rows[0].receipt;
  assert(receipt.ok === true && receipt.merchant_products_promoted === 2, "Merchant draft/due product release wrong");
  assert(receipt.qa_product_drafts_preserved === 4, "QA source count wrong");
  const rows = (await db.query("SELECT slug,status FROM public.products ORDER BY slug")).rows;
  assert(rows.filter(p => p.slug.startsWith('qa-')).every(p => p.status !== 'published'), "QA product published");
  assert(rows.find(p => p.slug === 'internal-fixture').status === 'draft', "QA test punctuation bypassed filter");
  assert(rows.find(p => p.slug === 'merchant-kit').status === 'published', "Merchant draft not published");
  assert(rows.find(p => p.slug === 'merchant-due').status === 'published', "Merchant scheduled not published");
  const snap = (await db.query("SELECT snapshot FROM public.store_versions LIMIT 1")).rows[0].snapshot;
  assert(snap.products.length === 2, "Snapshot includes private products");
  assert(snap.variants.length === 2 && snap.images.length === 2 && snap.xp_rules.length === 2,
    "Snapshot includes private linked media, variants or XP rules");
  assert(snap.collections.length === 1 && snap.sections.length === 1, "QA collection/section promoted");
  assert((await db.query("SELECT count(*)::int AS n FROM public.store_audit_log WHERE action='deploy'")).rows[0].n === 1,
    "Deploy audit missing");
  await db.exec(`
    INSERT INTO public.products(slug,title,status,publish_at) VALUES
      ('qa-cron-private','[QA] Should Not Publish','scheduled', now() - interval '1 hour'),
      ('merchant-cron','Scheduled Normal Merchant','scheduled', now() - interval '1 hour');
  `);
  await db.query("SELECT public.process_scheduled_store_publishes()");
  const cronRows = (await db.query("SELECT slug,status FROM public.products WHERE slug IN ('qa-cron-private','merchant-cron') ORDER BY slug")).rows;
  assert(cronRows.find(p => p.slug === 'qa-cron-private').status === 'scheduled', "Cron published QA item");
  assert(cronRows.find(p => p.slug === 'merchant-cron').status === 'published', "Cron did not publish merchant item");
  console.log("SPEC037_PGLITE_CATALOG_RELEASE_PASS: unauthorized, invalid input, QA privacy, merchant due/drafts, coherent snapshot, audit, QA-safe cron");
} finally {
  await db.close();
}
