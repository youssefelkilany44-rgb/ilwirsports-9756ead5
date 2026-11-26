// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect, describe } from "vitest";
import {
  projectMediaSlotRow,
  productMediaSlotRequest,
  productMediaSlotReceiptSchema,
} from "@/lib/store/product-media-slots";
const db = new PGlite();
const id = (n: number) => "03000000-0000-4000-8000-" + String(n).padStart(12, "0");
const actor = id(1),
  outsider = id(2),
  asset = id(3),
  sha = "a".repeat(64),
  other = "b".repeat(64);
const path = (hash = sha) =>
  "https://test.supabase.co/storage/v1/object/public/store-assets/library/" + hash + ".png";
const sources = [
  [
    "products",
    "id",
    [
      "thumb_url",
      "video_url",
      "video_poster_url",
      "spin_frames",
      "metadata",
      "description",
      "faq",
      "pillars",
      "customer_input_schema",
      "external_url",
    ],
  ],
  ["product_images", "id", ["url"]],
  ["store_collections", "id", ["hero_url", "subtitle"]],
  ["store_homepage_sections", "id", ["payload"]],
  ["store_versions", "id", ["snapshot"]],
  ["articles", "id", ["hero_url", "metadata", "body_md", "excerpt"]],
  ["store_visual_page_revisions", "page_id", ["document"], "revision"],
  ["store_visual_page_receipts", "request_id", ["request", "result"]],
  ["article_agent_revisions", "id", ["previous_content"]],
  ["store_product_input_drafts", "product_id", ["draft"]],
  ["product_seo_drafts", "product_id", ["faq", "pillars"]],
  ["product_ai_drafts", "id", ["snapshot"]],
  ["store_audit_log", "id", ["before", "after"]],
] as const;
const backfill = (source: string, limit = 25, user = actor, request = randomUUID()) =>
  db.query<{ v: { processed: number; backfilled: boolean; scanned: number } }>(
    "SELECT public.backfill_store_media_references($1,$2,$3,$4) v",
    [user, source, request, limit],
  );
type IndexResult = {
  matchedCount: number;
  usage: { source: string; record_id: string; record_revision: number; field: string }[];
  coverage: { source: string; backfilled: boolean; gapCount: number }[];
  complete: boolean;
  physicalDeletionAllowed: boolean;
};
const inspect = async (user = actor) =>
  (
    await db.query<{ v: IndexResult }>(
      "SELECT public.inspect_store_media_reference_index($1,$2) v",
      [user, asset],
    )
  ).rows[0].v;
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE storage.objects(bucket_id text);ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
 CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS 'SELECT $1 = ''${actor}''::uuid AND $2 = ''admin''::public.app_role';`);
  await db.exec(
    readFileSync("supabase/migrations/20261124223100_omnicommerce_media_library.sql", "utf8"),
  );
  await db.exec(
    readFileSync("supabase/migrations/20261124223750_omnicommerce_media_lineage.sql", "utf8"),
  );
  await db.query(
    "INSERT INTO public.store_media_assets(id,sha256,path,mime,bytes,name,folder,actor) VALUES($1,$2,$3,'image/png',12,'approved','',$4)",
    [asset, sha, "library/" + sha + ".png", actor],
  );
  for (const [table, key, fields, rev] of sources) {
    const columns = fields.map((f) => '"' + f + '" text').join(",");
    await db.exec(
      `CREATE TABLE public.${table}(${key} uuid NOT NULL,${rev ? "revision integer NOT NULL," : ""}${columns},PRIMARY KEY(${key}${rev ? ",revision" : ""}));`,
    );
  }

  await db.exec(`ALTER TABLE products ADD COLUMN slug text, ADD COLUMN status text DEFAULT 'draft', ADD COLUMN title text, ADD COLUMN archived_at timestamptz;
 ALTER TABLE product_images ADD COLUMN product_id uuid REFERENCES products(id), ADD COLUMN alt text, ADD COLUMN position integer;
 CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES products(id),size text,color text,sku text);
 CREATE VIEW store_public_products AS SELECT * FROM products WHERE status='published';
 CREATE VIEW store_public_product_images AS SELECT i.* FROM product_images i JOIN store_public_products p ON p.id=i.product_id;
 CREATE VIEW store_public_product_variants AS SELECT v.* FROM product_variants v JOIN store_public_products p ON p.id=v.product_id;`);
  // Existing rows have no trigger capture until transactional backfill.
  await db.query("INSERT INTO public.products(id,thumb_url,metadata) VALUES($1,$2,$3),($4,$5,$6)", [
    id(10),
    path(),
    JSON.stringify({ x: path() }),
    id(20),
    path(other),
    JSON.stringify({ x: path() }),
  ]);
  await db.query(
    "INSERT INTO public.store_visual_page_revisions(page_id,revision,document) VALUES($1,1,$2),($1,2,$3)",
    [id(30), path(), path()],
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261124224600_omnicommerce_media_reference_index.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync("supabase/migrations/20261127100200_omnicommerce_product_media_slots.sql", "utf8"),
  );
  await db.query("UPDATE products SET slug='approved',status='published' WHERE id=$1", [id(10)]);
  await db.query("UPDATE products SET slug='private',status='draft' WHERE id=$1", [id(20)]);
  await db.query(
    "INSERT INTO product_images(id,product_id,url,alt) VALUES($1,$2,$3,'approved'),($4,$5,$6,'other')",
    [id(70), id(10), "/store/approved.png", id(71), id(20), "/store/other.png"],
  );
  await db.query("INSERT INTO product_variants(id,product_id) VALUES($1,$2),($3,$4)", [
    id(80),
    id(10),
    id(81),
    id(20),
  ]);
}, 30000);
afterAll(() => db.close());

const mutate = async (
  o: {
    product?: string;
    slot?: string;
    variant?: string | null;
    expected?: number;
    request?: string;
    asset?: string | null;
    gallery?: string | null;
    source?: string | null;
    user?: string;
  } = {},
) =>
  (
    await db.query<{ v: import("@/lib/store/product-media-slots").ProductMediaSlotReceipt }>(
      "SELECT public.mutate_store_product_media_slot($1,$2,$3,$4,$5,$6,$7,$8,$9) v",
      [
        o.user ?? actor,
        o.product ?? id(10),
        o.slot ?? "social",
        o.variant ?? null,
        o.expected ?? 0,
        o.request ?? randomUUID(),
        o.asset === undefined ? asset : o.asset,
        o.gallery ?? null,
        o.source === undefined ? sha : o.source,
      ],
    )
  ).rows[0].v;
describe("independent product media slot authority candidate", () => {
  it("assigns a registered asset and returns exact replay receipt without duplicate writes", async () => {
    const request = randomUUID(),
      r = await mutate({ request });
    expect(r.slot.version).toBe(1);
    expect(productMediaSlotReceiptSchema.parse(r)).toEqual(r);
    expect(await mutate({ request })).toEqual(r);
    await expect(mutate({ request, slot: "search" })).rejects.toThrow(
      "media_slot_request_conflict",
    );
    expect((await inspect()).coverage).toHaveLength(16);
  });
  it("rejects outsider, invalid digest, cross-product gallery and variant", async () => {
    await expect(mutate({ user: outsider })).rejects.toThrow("media_slot_forbidden");
    await expect(mutate({ slot: "cart", source: other })).rejects.toThrow(
      "media_slot_asset_unavailable",
    );
    await expect(
      mutate({ slot: "cart", asset: null, gallery: id(71), source: "/store/other.png" }),
    ).rejects.toThrow("media_slot_gallery_mismatch");
    await expect(mutate({ slot: "variant:" + id(81), variant: id(81) })).rejects.toThrow(
      "media_slot_variant_mismatch",
    );
  });
  it("keeps independent slots, rejects stale versions, and clears with monotonic tombstone", async () => {
    const v = await mutate({
      slot: "variant:" + id(80),
      variant: id(80),
      asset: null,
      gallery: id(70),
      source: "/store/approved.png",
    });
    expect(v.slot.version).toBe(1);
    await expect(mutate({ expected: 0 })).rejects.toThrow("media_slot_stale");
    const cleared = await mutate({ expected: 1, asset: null, source: null });
    expect(cleared.slot.version).toBe(2);
    const { rows } = await db.query(
      "SELECT slot_key FROM store_public_product_media_slots WHERE product_id=$1",
      [id(10)],
    );
    expect(rows).toEqual([{ slot_key: "variant:" + id(80) }]);
  });
  it("prevents stale gallery source at confirm and excludes private catalogue rows", async () => {
    await db.query("UPDATE product_images SET url='/store/revised.png' WHERE id=$1", [id(70)]);
    await expect(
      mutate({ slot: "hover", asset: null, gallery: id(70), source: "/store/approved.png" }),
    ).rejects.toThrow("media_slot_gallery_mismatch");
    await mutate({ product: id(20), slot: "social" });
    expect(
      (
        await db.query("SELECT * FROM store_public_product_media_slots WHERE product_id=$1", [
          id(20),
        ])
      ).rows,
    ).toEqual([]);
    const acl = await db.query<{ direct: boolean; rpc: boolean }>(
      "SELECT has_table_privilege('anon','store_product_media_slots','SELECT') direct,has_function_privilege('authenticated','mutate_store_product_media_slot(uuid,uuid,text,uuid,integer,uuid,uuid,uuid,text)','EXECUTE') rpc",
    );
    expect(acl.rows[0]).toEqual({ direct: false, rpc: false });
  });
  it("projects only safe images and rejects ambiguous sources", () => {
    const row = {
      slot_key: "social",
      asset_id: asset,
      asset_path: "library/" + sha + ".png",
      version: 1,
      alt: "Real",
    };
    expect(projectMediaSlotRow(row, "https://test.supabase.co")?.url).toBe(path());
    expect(
      projectMediaSlotRow({ ...row, asset_path: "private/paid.pdf" }, "https://test.supabase.co"),
    ).toBeNull();
    expect(
      productMediaSlotRequest.safeParse({
        productId: id(10),
        slot: "social",
        expected: 0,
        requestId: randomUUID(),
        assetId: asset,
        galleryImageId: id(70),
      }).success,
    ).toBe(false);
  });
});
