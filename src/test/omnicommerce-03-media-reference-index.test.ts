// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, it, expect, describe } from "vitest";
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
    const jsonFields = new Set([
      "spin_frames",
      "metadata",
      "faq",
      "pillars",
      "customer_input_schema",
      "payload",
      "snapshot",
      "document",
      "request",
      "result",
      "previous_content",
      "draft",
      "before",
      "after",
    ]);
    const columns = fields
      .map((f) => '"' + f + '" ' + (jsonFields.has(f) ? "jsonb" : "text"))
      .join(",");
    await db.exec(
      `CREATE TABLE public.${table}(${key} uuid NOT NULL,${rev ? "revision integer NOT NULL," : ""}${columns},PRIMARY KEY(${key}${rev ? ",revision" : ""}));`,
    );
  }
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
    [id(30), JSON.stringify(path()), JSON.stringify(path())],
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261124224600_omnicommerce_media_reference_index.sql",
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
describe("transactional known-source media index", () => {
  it("exposes explicit incomplete coverage and no delete authorization before backfill", async () => {
    const result = await inspect();
    expect(result.matchedCount).toBe(0);
    expect(result.coverage).toHaveLength(14);
    expect(result.coverage.every((x) => !x.backfilled)).toBe(true);
    expect(result.complete).toBe(false);
    expect(result.physicalDeletionAllowed).toBe(false);
  });
  it("indexes existing rows in bounded batches, with new lower-key writes captured transactionally", async () => {
    expect((await backfill("products", 1)).rows[0].v).toMatchObject({
      processed: 1,
      backfilled: false,
      scanned: 1,
    });
    await db.query("INSERT INTO public.products(id,thumb_url) VALUES($1,$2)", [id(9), path()]);
    await db.query("UPDATE public.products SET metadata=$1 WHERE id=$2", [
      JSON.stringify(path(other)),
      id(10),
    ]);
    expect((await backfill("products", 1)).rows[0].v).toMatchObject({
      processed: 1,
      backfilled: false,
      scanned: 2,
    });
    expect((await backfill("products", 1)).rows[0].v).toMatchObject({
      processed: 0,
      backfilled: true,
      scanned: 2,
    });
    const r = await inspect();
    expect(r.matchedCount).toBe(3);
    expect(r.usage.map((u) => [u.record_id, u.field])).toEqual([
      [id(9), "thumb_url"],
      [id(10), "thumb_url"],
      [id(20), "metadata"],
    ]);
  });
  it("replays an exact backfill request without advancing another batch and rejects changed inputs", async () => {
    const request = randomUUID();
    const first = await backfill("product_images", 1, actor, request);
    expect((await backfill("product_images", 1, actor, request)).rows).toEqual(first.rows);
    await expect(backfill("products", 1, actor, request)).rejects.toThrow(
      "media_reference_request_conflict",
    );
    await expect(backfill("product_images", 2, actor, request)).rejects.toThrow(
      "media_reference_request_conflict",
    );
  });
  it("uses compound revision keysets without skipping a retained revision", async () => {
    for (let i = 0; i < 3; i++) await backfill("store_visual_page_revisions", 1);
    const r = await inspect();
    expect(
      r.usage
        .filter((u) => u.source === "store_visual_page_revisions")
        .map((u) => u.record_revision),
    ).toEqual([1, 2]);
  });
  it("deduplicates references per field, captures replacement and deletion, and rolls back index writes with source changes", async () => {
    await db.query("INSERT INTO public.articles(id,body_md) VALUES($1,$2)", [
      id(40),
      path() + " " + path(),
    ]);
    expect((await inspect()).usage.filter((u) => u.source === "articles")).toHaveLength(1);
    await db.exec("BEGIN");
    await db.query("UPDATE public.articles SET body_md=$1 WHERE id=$2", [path(other), id(40)]);
    expect((await inspect()).usage.filter((u) => u.source === "articles")).toHaveLength(0);
    await db.exec("ROLLBACK");
    expect((await inspect()).usage.filter((u) => u.source === "articles")).toHaveLength(1);
    await db.query("DELETE FROM public.articles WHERE id=$1", [id(40)]);
    expect((await inspect()).usage.filter((u) => u.source === "articles")).toHaveLength(0);
  });
  it("tracks oversized fields as explicit gaps and clears on replacement", async () => {
    await db.query("INSERT INTO public.store_versions(id,snapshot) VALUES($1,$2)", [
      id(50),
      JSON.stringify("x".repeat(2097153) + path()),
    ]);
    expect((await inspect()).coverage.find((c) => c.source === "store_versions")?.gapCount).toBe(1);
    await db.query("UPDATE public.store_versions SET snapshot=$1 WHERE id=$2", [
      JSON.stringify(path()),
      id(50),
    ]);
    const r = await inspect();
    expect(r.coverage.find((c) => c.source === "store_versions")?.gapCount).toBe(0);
    expect(r.usage.some((u) => u.source === "store_versions")).toBe(true);
  });
  it("indexes source dependencies from typed derivative jobs without indexing an asset as its own upload", async () => {
    const job = id(60);
    await db.query(
      `INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes,origin_kind,origin_source_id,origin_source_sha,origin_transform,expected_sha256,output_width,output_height)
   VALUES($1,$2,'derived','derivatives','image/webp',12,'derivative',$3,$4,'{"mode":"crop","width":120,"height":60,"focalX":0.5,"focalY":0.5}'::jsonb,$5,120,60)`,
      [job, actor, asset, sha, other],
    );
    expect(
      (await inspect()).usage.some(
        (u) =>
          u.source === "store_media_uploads" &&
          u.record_id === job &&
          u.field === "origin_source_sha",
      ),
    ).toBe(true);
  });
  it("rejects unauthorized actors, unknown sources and invalid limits, denies direct service-role index writes", async () => {
    await expect(backfill("products", 1, outsider)).rejects.toThrow("media_reference_forbidden");
    await expect(inspect(outsider)).rejects.toThrow("media_reference_forbidden");
    await expect(backfill("auth.users", 1)).rejects.toThrow("media_reference_invalid_source");
    await expect(backfill("products", 101)).rejects.toThrow("media_reference_invalid_limit");
    await db.exec("SET ROLE service_role");
    try {
      await expect(db.exec("DELETE FROM public.store_media_references")).rejects.toThrow(
        /permission denied/i,
      );
      expect(await inspect()).toBeTruthy();
    } finally {
      await db.exec("RESET ROLE");
    }
    const acl = await db.query<{ read: boolean; exec: boolean }>(
      "SELECT has_table_privilege('authenticated','public.store_media_references','SELECT') read,has_function_privilege('anon','public.inspect_store_media_reference_index(uuid,uuid)','EXECUTE') exec",
    );
    expect(acl.rows[0]).toEqual({ read: false, exec: false });
  });
  it("never serializes unrelated columns during insert, update, backfill or delete", async () => {
    await db.exec(
      "CREATE TYPE public.media_ref_unrelated AS RANGE(subtype=integer); CREATE FUNCTION public.media_ref_forbid_json(public.media_ref_unrelated) RETURNS json LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unrelated_payload_serialized'; END $$; CREATE CAST (public.media_ref_unrelated AS json) WITH FUNCTION public.media_ref_forbid_json(public.media_ref_unrelated); ALTER TABLE public.products ADD COLUMN unrelated_payload public.media_ref_unrelated;",
    );
    // Negative control: a whole-row JSON conversion really invokes the forbidden cast.
    await expect(
      db.exec("SELECT to_jsonb(ROW('[1,2)'::public.media_ref_unrelated))"),
    ).rejects.toThrow("unrelated_payload_serialized");
    await db.query(
      "INSERT INTO public.products(id,thumb_url,unrelated_payload) VALUES($1,$2,'[1,2)'::public.media_ref_unrelated)",
      [id(80), path()],
    );
    await db.query(
      "UPDATE public.products SET unrelated_payload='[3,4)'::public.media_ref_unrelated WHERE id=$1",
      [id(80)],
    );
    await db.query("UPDATE public.products SET thumb_url=$1 WHERE id=$2", [path(other), id(80)]);
    await db.exec(
      "UPDATE public.store_media_reference_sources SET cursor_id=NULL,cursor_revision=0,backfilled=false,scanned=0 WHERE source='products'",
    );
    await backfill("products", 100);
    const refs = await db.query<{ sha256: string }>(
      "SELECT sha256 FROM public.store_media_references WHERE source='products' AND record_id=$1",
      [id(80)],
    );
    expect(refs.rows).toEqual([{ sha256: other }]);
    await db.query("DELETE FROM public.products WHERE id=$1", [id(80)]);
    expect(
      (
        await db.query(
          "SELECT 1 FROM public.store_media_references WHERE source='products' AND record_id=$1",
          [id(80)],
        )
      ).rows,
    ).toEqual([]);
  });
  it("bounds native JSONB before extracting references and retains string keys and nested values", async () => {
    await db.query(
      "INSERT INTO public.store_versions(id,snapshot) VALUES($1,jsonb_build_object('large',repeat('x',2097153),'url',$2::text))",
      [id(81), path()],
    );
    expect((await inspect()).coverage.find((c) => c.source === "store_versions")?.gapCount).toBe(1);
    expect(
      (
        await db.query(
          "SELECT 1 FROM public.store_media_references WHERE source='store_versions' AND record_id=$1",
          [id(81)],
        )
      ).rows,
    ).toEqual([]);
    await db.query(
      "UPDATE public.store_versions SET snapshot=jsonb_build_object($1::text,false,'nested',jsonb_build_array(jsonb_build_object('url',$2::text)),'numeric','1e100000'::numeric) WHERE id=$3",
      [path(other), path(), id(81)],
    );
    expect(
      (
        await db.query<{ sha256: string }>(
          "SELECT sha256 FROM public.store_media_references WHERE source='store_versions' AND record_id=$1 ORDER BY sha256",
          [id(81)],
        )
      ).rows,
    ).toEqual([{ sha256: sha }, { sha256: other }]);
    expect((await inspect()).coverage.find((c) => c.source === "store_versions")?.gapCount).toBe(0);
    await db.query("DELETE FROM public.store_versions WHERE id=$1", [id(81)]);
  });
  it("cleans old compound keys and oversized gaps without inspecting deleted payloads", async () => {
    await db.query(
      "INSERT INTO public.store_visual_page_revisions(page_id,revision,document) VALUES($1,1,$2)",
      [id(82), JSON.stringify({ url: path() })],
    );
    await db.query(
      "UPDATE public.store_visual_page_revisions SET page_id=$1,revision=2 WHERE page_id=$2",
      [id(83), id(82)],
    );
    const rows = (
      await db.query<{ record_id: string; record_revision: number }>(
        "SELECT record_id,record_revision FROM public.store_media_references WHERE source='store_visual_page_revisions' AND record_id=ANY($1::uuid[])",
        [[id(82), id(83)]],
      )
    ).rows;
    expect(rows).toEqual([{ record_id: id(83), record_revision: 2 }]);
    await db.query(
      "UPDATE public.store_visual_page_revisions SET document=jsonb_build_object('large',repeat('x',2097153)) WHERE page_id=$1",
      [id(83)],
    );
    await db.query("DELETE FROM public.store_visual_page_revisions WHERE page_id=$1", [id(83)]);
    expect(
      (
        await db.query(
          "SELECT 1 FROM public.store_media_reference_gaps WHERE source='store_visual_page_revisions' AND record_id=$1",
          [id(83)],
        )
      ).rows,
    ).toEqual([]);
  });
  it("resets coverage and references on source truncate, and never permits physical deletion even if all known sources are backfilled", async () => {
    await db.exec("TRUNCATE public.products");
    expect((await inspect()).coverage.find((c) => c.source === "products")).toMatchObject({
      backfilled: false,
    });
    for (const [source] of sources) await backfill(source, 100);
    await backfill("store_media_uploads", 100);
    const r = await inspect();
    expect(r.coverage.every((c) => c.backfilled && c.gapCount === 0)).toBe(true);
    expect(r.usage.some((u) => u.source === "products")).toBe(false);
    expect(r.complete).toBe(false);
    expect(r.physicalDeletionAllowed).toBe(false);
  });
});
