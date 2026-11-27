import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const migration = readFileSync(
  resolve(
    __dirname,
    "../../supabase/migrations/20261124102700_omnicommerce_article_product_event_receipts.sql",
  ),
  "utf8",
);
const ids = Array.from({ length: 4 }, (_, i) => `11111111-1111-4111-8111-11111111111${i}`);
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.products(id uuid PRIMARY KEY,status text,is_active boolean,catalog_visible boolean,archived_at timestamptz,draft_of uuid,early_access_until timestamptz,slug text);
    CREATE TABLE public.articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,body_md text);
    CREATE TABLE public.store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),action text,entity text,entity_id uuid,created_at timestamptz DEFAULT now());
    CREATE TABLE public.article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text);
  `);
  await db.exec(migration);
  for (const id of ids)
    await db.query("INSERT INTO products VALUES($1,'published',true,true,null)", [id]);
  await db.query("UPDATE products SET catalog_visible=false WHERE id=$1", [ids[1]]);
  await db.query("INSERT INTO articles(product_id,body_md) VALUES($1,'manual copy')", [ids[2]]);
  await db.query(
    "INSERT INTO article_agent_memory VALUES($1,'product','deferred','[]','owner_priority','keep')",
    ["product:" + ids[3]],
  );
  for (const id of [...ids, ids[0]])
    await db.query(
      "INSERT INTO store_audit_log(action,entity,entity_id) VALUES('product.publish','products',$1)",
      [id],
    );
});
afterAll(async () => {
  await db?.close();
});
describe("publication event reconciliation against actual SQL", () => {
  it("denies unprivileged execution and receipt reads", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("SET ROLE " + role);
      await expect(db.query("SELECT public.reconcile_article_product_events(20)")).rejects.toThrow(
        /permission denied/i,
      );
      await expect(db.query("SELECT * FROM article_product_event_receipts")).rejects.toThrow(
        /permission denied/i,
      );
      await db.exec("RESET ROLE");
    }
  });
  it("consumes a bounded batch, deduplicates events, preserves existing editorial state and rejects private products", async () => {
    await db.exec("SET ROLE service_role");
    const first = await db.query<{ result: { receipts: unknown[] } }>(
      "SELECT public.reconcile_article_product_events(2) AS result",
    );
    expect(first.rows[0].result.receipts).toHaveLength(2);
    await db.query("SELECT public.reconcile_article_product_events(20)");
    const replay = await db.query<{ result: { receipts: unknown[] } }>(
      "SELECT public.reconcile_article_product_events(20) AS result",
    );
    expect(replay.rows[0].result.receipts).toHaveLength(0);
    const counts = await db.query<{ outcome: string; n: number }>(
      "SELECT outcome,count(*)::int AS n FROM article_product_event_receipts GROUP BY outcome ORDER BY outcome",
    );
    expect(counts.rows).toEqual([
      { outcome: "article_preserved", n: 1 },
      { outcome: "research_already_exists", n: 2 },
      { outcome: "research_queued", n: 1 },
      { outcome: "source_not_public", n: 1 },
    ]);
    await db.exec("RESET ROLE");
    expect((await db.query("SELECT body_md FROM articles")).rows).toEqual([
      { body_md: "manual copy" },
    ]);
    expect(
      (await db.query("SELECT state,last_action FROM article_agent_memory ORDER BY topic_key"))
        .rows,
    ).toEqual([
      { state: "research", last_action: "product_published" },
      { state: "deferred", last_action: "owner_priority" },
    ]);
  });
});
