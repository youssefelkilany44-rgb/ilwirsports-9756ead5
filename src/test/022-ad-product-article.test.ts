// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: () => null,
  notFound: () => { throw new Error("Not found"); },
}));
vi.mock("@/lib/admin-articles.functions", () => ({
  getPublicArticle: vi.fn(),
  getRelatedArticles: vi.fn(),
}));
vi.mock("@/lib/seo-jsonld", () => ({
  buildArticleGraph: vi.fn(() => []),
  jsonLdScript: vi.fn(() => ({ type: "application/ld+json", children: "{}" })),
}));
vi.mock("@/lib/routes", () => ({ APP_ORIGIN: "https://ilwirsports.app", APP_BRAND: "ILWIR SPORTS" }));
vi.mock("@/lib/seo-taxonomy", () => ({ getSport: () => null }));
vi.mock("@/lib/discovery-rails.functions", () => ({ getDiscoveryRails: vi.fn() }));
vi.mock("@/lib/ssr-deadline", () => ({
  withDeadline: vi.fn(),
  SSR_LOADER_DEADLINE_MS: 1000,
}));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/seo/DiscoveryRails", () => ({ DiscoveryRails: () => null }));

import { Route } from "@/routes/blog.$slug";

type RobotsMeta = { name?: string; content?: string };
type HeadContext = {
  loaderData: Record<string, unknown>;
  params: { slug: string };
};

const head = (Route.options as unknown as {
  head: (context: HeadContext) => { meta?: RobotsMeta[] };
}).head;

function robotsFor(isUnenrichedProductArticle: unknown): RobotsMeta | undefined {
  const result = head({
    params: { slug: "product-guide" },
    loaderData: {
      title: "Product guide",
      excerpt: "Facts from the product record.",
      hero_url: null,
      published_at: "2026-10-20T00:00:00.000Z",
      updated_at: null,
      author_name: "ILWIR Editorial",
      is_unenriched_product_article: isUnenrichedProductArticle,
    },
  });
  return result.meta?.find((row) => row.name === "robots");
}

describe("Spec 022 AD T104 product article indexing", () => {
  it("noindexes auto-generated product articles until they are enriched", () => {
    expect(robotsFor(true)).toEqual({ name: "robots", content: "noindex,follow" });
  });

  it("allows enriched auto articles and manual articles to remain indexable", () => {
    expect(robotsFor(false)).toBeUndefined();
    expect(robotsFor("false")).toBeUndefined();
    expect(robotsFor(undefined)).toBeUndefined();
  });
});

const STAFF = "00000000-0000-4000-8000-000000000001";
const NO_ROLE = "00000000-0000-4000-8000-000000000009";
const AUTO_PRODUCT = "00000000-0000-4000-8000-000000000010";
const ORDERED_PRODUCT = "00000000-0000-4000-8000-000000000011";
const ROLLBACK_PRODUCT = "00000000-0000-4000-8000-000000000012";
const DENIED_PRODUCT = "00000000-0000-4000-8000-000000000013";
const RESTRICTED_PRODUCT = "00000000-0000-4000-8000-000000000014";
const AUTO_PUBLISHED = "00000000-0000-4000-8000-0000000000a1";
const AUTO_SCHEDULED = "00000000-0000-4000-8000-0000000000a2";
const MANUAL_ARTICLE = "00000000-0000-4000-8000-0000000000a3";
const ORDERED_ARTICLE = "00000000-0000-4000-8000-0000000000a4";
const ROLLBACK_ARTICLE = "00000000-0000-4000-8000-0000000000a5";
const DENIED_ARTICLE = "00000000-0000-4000-8000-0000000000a6";
const RESTRICTED_ARTICLE = "00000000-0000-4000-8000-0000000000a7";
const STRING_AUTO_ARTICLE = "00000000-0000-4000-8000-0000000000a8";
const ORDERED_VARIANT = "00000000-0000-4000-8000-0000000000b1";
const ORDER_ITEM = "00000000-0000-4000-8000-0000000000b2";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
    create table public.user_roles(user_id uuid, role public.app_role);
    create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql as $$
      select exists(select 1 from public.user_roles where user_id=_user_id and (role=_role or (_role='admin' and role='super_admin')))
    $$;
    create table public.products(
      id uuid primary key, title text not null, slug text unique not null, product_kind text,
      is_active boolean default false, status text default 'draft', catalog_visible boolean default false, archived_at timestamptz
    );
    create table public.product_variants(id uuid primary key, product_id uuid references public.products(id) on delete cascade);
    create table public.order_items(id uuid primary key, variant_id uuid references public.product_variants(id) on delete restrict);
    create table public.product_delete_guard(
      id uuid primary key, product_id uuid references public.products(id) on delete restrict
    );
    create table public.articles(
      id uuid primary key,
      product_id uuid references public.products(id) on delete set null,
      status text not null,
      metadata jsonb not null default '{}'::jsonb
    );
    create table public.store_audit_log(
      id uuid primary key default gen_random_uuid(), actor uuid, action text not null, entity text not null,
      entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now()
    );
    insert into public.user_roles values ('${STAFF}','store_manager');
    insert into public.products(id,title,slug,product_kind,is_active,status,catalog_visible) values
      ('${AUTO_PRODUCT}','Auto jersey','auto-jersey','physical',false,'draft',false),
      ('${ORDERED_PRODUCT}','Ordered jersey','ordered-jersey','physical',true,'published',true),
      ('${ROLLBACK_PRODUCT}','Rollback jersey','rollback-jersey','physical',false,'draft',false),
      ('${DENIED_PRODUCT}','Denied jersey','denied-jersey','physical',false,'draft',false),
      ('${RESTRICTED_PRODUCT}','Restricted jersey','restricted-jersey','physical',false,'draft',false);
    insert into public.product_variants(id,product_id) values ('${ORDERED_VARIANT}','${ORDERED_PRODUCT}');
    insert into public.order_items(id,variant_id) values ('${ORDER_ITEM}','${ORDERED_VARIANT}');
    insert into public.product_delete_guard(id,product_id) values ('00000000-0000-4000-8000-0000000000b3','${RESTRICTED_PRODUCT}');
    insert into public.articles(id,product_id,status,metadata) values
      ('${AUTO_PUBLISHED}','${AUTO_PRODUCT}','published','{"auto":true}'),
      ('${AUTO_SCHEDULED}','${AUTO_PRODUCT}','scheduled','{"auto":true}'),
      ('${MANUAL_ARTICLE}','${AUTO_PRODUCT}','published','{"auto":false}'),
      ('${ORDERED_ARTICLE}','${ORDERED_PRODUCT}','published','{"auto":true}'),
      ('${ROLLBACK_ARTICLE}','${ROLLBACK_PRODUCT}','published','{"auto":true}'),
      ('${DENIED_ARTICLE}','${DENIED_PRODUCT}','published','{"auto":true}'),
      ('${RESTRICTED_ARTICLE}','${RESTRICTED_PRODUCT}','published','{"auto":true}'),
      ('${STRING_AUTO_ARTICLE}','${AUTO_PRODUCT}','published','{"auto":"true"}');
  `);
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8"));
  const assignedMigration = readFileSync(
    join(__dirname, "../../supabase/migrations/20261022096000_publish_cron_host.sql"),
    "utf8",
  );
  const t105Start = assignedMigration.indexOf("-- Spec 022 AD T105");
  if (t105Start < 0) throw new Error("The assigned publish migration is missing its T105 boundary marker.");
  await db.exec(assignedMigration.slice(0, t105Start));
});

afterAll(async () => { await db?.close(); });

async function deleteProduct(productId: string, actor = STAFF): Promise<string> {
  const result = await db.query<{ outcome: string }>(
    "select public.delete_store_product_if_unordered($1::uuid,$2::uuid) as outcome",
    [productId, actor],
  );
  return result.rows[0].outcome;
}

async function articleState(id: string): Promise<{ status: string; product_id: string | null }> {
  const result = await db.query<{ status: string; product_id: string | null }>(
    "select status, product_id from public.articles where id=$1::uuid",
    [id],
  );
  return result.rows[0];
}

async function productExists(id: string): Promise<boolean> {
  const result = await db.query<{ exists: boolean }>(
    "select exists(select 1 from public.products where id=$1::uuid) as exists",
    [id],
  );
  return result.rows[0].exists;
}

describe.sequential("Spec 022 AD T104 product delete article effect is atomic", () => {
  it("drafts linked auto articles and clears the association only on a successful delete", async () => {
    expect(await deleteProduct(AUTO_PRODUCT)).toBe("deleted");
    expect(await productExists(AUTO_PRODUCT)).toBe(false);
    expect(await articleState(AUTO_PUBLISHED)).toEqual({ status: "draft", product_id: null });
    expect(await articleState(AUTO_SCHEDULED)).toEqual({ status: "draft", product_id: null });
    expect(await articleState(MANUAL_ARTICLE)).toEqual({ status: "published", product_id: null });
    expect(await articleState(STRING_AUTO_ARTICLE)).toEqual({ status: "published", product_id: null });
  });

  it("does not touch an article when the order check refuses the RPC", async () => {
    expect(await deleteProduct(ORDERED_PRODUCT)).toBe("has_orders");
    expect(await productExists(ORDERED_PRODUCT)).toBe(true);
    expect(await articleState(ORDERED_ARTICLE)).toEqual({ status: "published", product_id: ORDERED_PRODUCT });
  });

  it("rolls the trigger update back with the product when the delete transaction aborts", async () => {
    await db.exec("begin");
    try {
      expect(await deleteProduct(ROLLBACK_PRODUCT)).toBe("deleted");
      expect(await productExists(ROLLBACK_PRODUCT)).toBe(false);
      expect(await articleState(ROLLBACK_ARTICLE)).toEqual({ status: "draft", product_id: null });
    } finally {
      await db.exec("rollback");
    }
    expect(await productExists(ROLLBACK_PRODUCT)).toBe(true);
    expect(await articleState(ROLLBACK_ARTICLE)).toEqual({ status: "published", product_id: ROLLBACK_PRODUCT });
  });

  it("leaves product and article unchanged when a separate RESTRICT foreign key blocks deletion", async () => {
    // The RPC source has a foreign_key_violation handler. This disposable PGlite fixture observed
    // a RESTRICT rejection; pin that local result and verify that neither row was changed.
    await expect(deleteProduct(RESTRICTED_PRODUCT)).rejects.toThrow(/RESTRICT|foreign key/i);
    expect(await productExists(RESTRICTED_PRODUCT)).toBe(true);
    expect(await articleState(RESTRICTED_ARTICLE)).toEqual({
      status: "published",
      product_id: RESTRICTED_PRODUCT,
    });
  });

  it("rejects a caller without the required product role before touching the article", async () => {
    await expect(deleteProduct(DENIED_PRODUCT, NO_ROLE)).rejects.toThrow(/forbidden/);
    expect(await productExists(DENIED_PRODUCT)).toBe(true);
    expect(await articleState(DENIED_ARTICLE)).toEqual({ status: "published", product_id: DENIED_PRODUCT });
  });
});
