import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
let db: PGlite;
const id = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;
 CREATE TABLE products(id uuid PRIMARY KEY,status text,is_active boolean,catalog_visible boolean,archived_at timestamptz,description text,title text,slug text,thumb_url text,primary_media text,updated_at timestamptz);
 CREATE TABLE product_images(product_id uuid,url text);
 CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,status text,published_at timestamptz,slug text,metadata jsonb);
 CREATE TABLE store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),entity_id uuid,entity text,action text,created_at timestamptz);
 CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,last_action text,checked_at timestamptz,next_review_at timestamptz);
 `);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261124183100_omnicommerce_article_backfill_receipts.sql",
      "utf8",
    ),
  );
  for (let n = 1; n <= 45; n++)
    await db.query(
      "INSERT INTO products VALUES($1,'published',true,true,null,repeat('A',160),'Kit','kit-'||$2,'https://example.com/kit.png',null,now()-make_interval(days=>$2::integer))",
      [id(n), n],
    );
  await db.query(
    "INSERT INTO articles(product_id,status,slug,metadata) VALUES($1,'draft','manual','{}')",
    [id(45)],
  );
  await db.query("UPDATE products SET catalog_visible=false WHERE id=$1", [id(44)]);
  await db.query(
    "INSERT INTO article_agent_memory VALUES($1,'deferred',now(),now()+interval '1 day')",
    ["product:" + id(43)],
  );
});
afterAll(async () => {
  await db?.close();
});
describe("bounded article backfill and CMS receipt", () => {
  it("finds older missing public sources, excludes manual draft, private and deferred products", async () => {
    const r = await db.query<{ product_id: string }>(
      "select * from omni_article_backfill_candidates(2)",
    );
    expect(r.rows.map((x) => x.product_id)).toEqual([id(42), id(41)]);
  });
  it("denies browser access to the private planner and receipts", async () => {
    await db.exec("SET ROLE authenticated");
    await expect(db.query("select * from omni_article_backfill_candidates(2)")).rejects.toThrow(
      /permission denied/i,
    );
    await expect(db.query("select * from article_product_publication_receipts")).rejects.toThrow(
      /permission denied/i,
    );
    await db.exec("RESET ROLE");
  });
  it("records one actual committed agent-owned CMS transition and no manual transition", async () => {
    const article = id(100);
    await db.query(
      "INSERT INTO store_audit_log(entity_id,entity,action,created_at) VALUES($1,'products','product.publish',now()-interval '1 hour')",
      [id(42)],
    );
    await db.query(
      'INSERT INTO articles VALUES($1,$2,\'draft\',null,\'kit-guide\',\'{"auto":true,"article_agent":"product","indexable":true}\')',
      [article, id(42)],
    );
    await db.query("UPDATE articles SET status='published',published_at=now() WHERE id=$1", [
      article,
    ]);
    await db.query("UPDATE articles SET status='published' WHERE id=$1", [article]);
    await db.query("UPDATE articles SET status='published',published_at=now() WHERE slug='manual'");
    const rows = (
      await db.query<any>(
        "select article_id,product_id,canonical_url,prior_publication_event_id,source_public_at_receipt,evidence from article_product_publication_receipts",
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      article_id: article,
      product_id: id(42),
      canonical_url: "https://ilwirsports.app/blog/kit-guide",
      evidence: "cms_transition",
    });
    expect(rows[0].prior_publication_event_id).toBeTruthy();
  });
  it("rejects auto publication when the product version changes and permits current version", async () => {
    const aid = id(101),
      pid = id(41);
    const version = (
      await db.query<{ updated_at: Date }>("select updated_at from products where id=$1", [pid])
    ).rows[0].updated_at.toISOString();
    const meta = {
      auto: true,
      article_agent: "product",
      autopilot_status: "published",
      indexable: true,
      product_source_updated_at: version,
    };
    await db.query(
      "insert into articles values($1,$2,'draft',null,'source-version-guide',$3::jsonb)",
      [aid, pid, JSON.stringify(meta)],
    );
    await db.query("update products set updated_at=now() where id=$1", [pid]);
    await expect(
      db.query("update articles set status='published',published_at=now() where id=$1", [aid]),
    ).rejects.toThrow(/article_product_source_changed/i);
    expect(
      (await db.query<any>("select status from articles where id=$1", [aid])).rows[0].status,
    ).toBe("draft");
    await db.query(
      "update articles set metadata=jsonb_set(metadata,'{product_source_updated_at}',to_jsonb((select updated_at from products where id=$2))) where id=$1",
      [aid, pid],
    );
    await db.query("update articles set status='published',published_at=now() where id=$1", [aid]);
    expect(
      (
        await db.query<any>(
          "select source_public_at_receipt from article_product_publication_receipts where article_id=$1",
          [aid],
        )
      ).rows,
    ).toEqual([{ source_public_at_receipt: true }]);
  });
});
