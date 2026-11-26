// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { evaluateArticleSkills } from "../lib/article-skill-registry";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { reviewNextArticleSkill } from "../lib/article-skill-runner.server";
const pid = "22222222-2222-4222-8222-222222222222",
  aid = "33333333-3333-4333-8333-333333333333",
  image = "https://example.com/product.jpg";
const version = "2026-11-27T00:00:00Z";
let db: PGlite;
async function rpc<T>(name: string, args: unknown[] = []): Promise<T> {
  return (
    await db.query<{ result: T }>(
      "select public." + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") as result",
      args,
    )
  ).rows[0].result;
}
const migrations = [
  "20261124102700_omnicommerce_article_product_event_receipts",
  "20261124183050_omnicommerce_workflows",
  "20261124183100_omnicommerce_article_backfill_receipts",
  "20261124223200_omnicommerce_canonical_event_producer",
  "20261124223300_omnicommerce_canonical_event_consumer",
  "20261124223600_omnicommerce_article_source_fence",
  "20261124223900_omnicommerce_article_skill_receipts",
];
const body = "practical guidance ".repeat(165) + "[Product](/product/kit)";
const article = { id: aid, title: "Kit guide", body_md: body, hero_url: image, faq: [] };
const product = {
  id: pid,
  slug: "kit",
  title: "Kit",
  description: "facts ".repeat(40),
  thumb_url: image,
};
type Binding = { fingerprint: string };
type Claim = { id: string; lease_token: string };
const verdict = {
  score: 95,
  critical: [],
  quality: [],
  kind: "separate_model_review",
  model: "google/gemini-2.5-flash",
};
describe("actual article source and skill publication fences", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(
      "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
    );
    await db.exec(
      readFileSync("src/test/fixtures/omnicommerce-event-native-bootstrap.sql", "utf8"),
    );
    await db.exec(
      "ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now(); ALTER TABLE products ADD COLUMN description text,ADD COLUMN thumb_url text,ADD COLUMN primary_media text,ADD COLUMN early_access_until timestamptz; ALTER TABLE product_images ADD COLUMN position int; ALTER TABLE product_variants ADD COLUMN size text,ADD COLUMN package_id uuid; ALTER TABLE product_packages ADD COLUMN title text; CREATE TABLE user_roles(user_id uuid,role text); CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,updated_at timestamptz NOT NULL,status text NOT NULL,slug text,metadata jsonb,body_md text,title text,hero_url text,faq jsonb,published_at timestamptz); CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text,checked_at timestamptz,next_review_at timestamptz); CREATE TABLE article_agent_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),run_day date,kind text,slot int,status text,detail text,finished_at timestamptz,UNIQUE(run_day,kind,slot));",
    );
    for (const m of migrations)
      await db.exec(readFileSync("supabase/migrations/" + m + ".sql", "utf8"));
  });
  afterAll(async () => {
    await db?.close();
  });
  it("requires source consumption, review activation, exact article and source revision, and transactional publication receipt", async () => {
    await db.query(
      "insert into products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug,description,updated_at,thumb_url) values($1,'physical','draft',false,false,1000,'MYR','Kit','kit',$2,now(),$3)",
      [pid, product.description, image],
    );
    await db.query(
      "update products set status='published',is_active=true,catalog_visible=true where id=$1",
      [pid],
    );
    expect(await rpc("omni_article_source_binding", [pid])).toBeNull();
    const { claims } = await rpc<{ claims: { event_id: string; lease_token: string }[] }>(
      "omni_growth_claim_events",
      [20],
    );
    for (const c of claims) await rpc("omni_growth_dispatch_event", [c.event_id, c.lease_token]);
    const binding = await rpc<Binding>("omni_article_source_binding", [pid]);
    expect(binding.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const metadata = {
      auto: true,
      article_agent: "product",
      source_binding_required: true,
      source_binding: binding,
    };
    await db.query(
      "insert into articles(id,product_id,updated_at,status,slug,metadata,body_md,title,hero_url,faq) values($1,$2,$3,'draft','kit-guide',$4,$5,$6,$7,'[]')",
      [aid, pid, version, JSON.stringify(metadata), body, article.title, image],
    );
    const report = evaluateArticleSkills({
      article,
      product,
      articleVersion: version,
      sourceFingerprint: binding.fingerprint,
    });
    expect(report.pass).toBe(true);
    const args = [aid, version, report.fingerprint, binding.fingerprint, JSON.stringify(report)];
    const receipt = await rpc<{ id: string; state: string }>("omni_article_skill_enqueue", args);
    expect(receipt.state).toBe("queued");
    expect((await rpc<{ id: string }>("omni_article_skill_enqueue", args)).id).toBe(receipt.id);
    expect(await rpc("omni_article_skill_claim")).toBeNull();
    await db.exec("update omni_article_skill_policy set enabled=true where id");
    const claim = await rpc<Claim>("omni_article_skill_claim");
    expect(claim.id).toBe(receipt.id);
    expect(await rpc("omni_article_skill_claim")).toBeNull();
    await expect(
      rpc("omni_article_skill_finish", [
        claim.id,
        claim.lease_token,
        "passed",
        JSON.stringify({ ...verdict, score: 89 }),
      ]),
    ).rejects.toThrow(/skill_review_gate_failed/);
    await expect(
      rpc("omni_article_skill_finish", [
        claim.id,
        claim.lease_token,
        "passed",
        JSON.stringify({ ...verdict, score: 90.5 }),
      ]),
    ).rejects.toThrow(/skill_review_gate_failed/);
    const publish =
      "update articles set status='published',published_at=now(),metadata=metadata||jsonb_build_object('autopilot_status','published','indexable',true,'article_skill_review_required',true,'article_skill_receipt_id',$2::text) where id=$1";
    await expect(db.query(publish, [aid, receipt.id])).rejects.toThrow(
      /article_skill_publication_gate_failed/,
    );
    expect(
      await rpc("omni_article_skill_finish", [
        claim.id,
        claim.lease_token,
        "passed",
        JSON.stringify(verdict),
      ]),
    ).toMatchObject({ state: "passed" });
    await expect(
      db.query(
        "update articles set body_md='changed',status='published',published_at=now(),metadata=metadata||jsonb_build_object('autopilot_status','published','indexable',true,'article_skill_receipt_id',$2::text) where id=$1",
        [aid, receipt.id],
      ),
    ).rejects.toThrow(/article_skill_publication_gate_failed/);
    await db.exec("begin");
    await db.query(publish, [aid, receipt.id]);
    await db.exec("rollback");
    expect(
      (await db.query("select * from article_product_publication_receipts")).rows,
    ).toHaveLength(0);
    await db.query(publish, [aid, receipt.id]);
    expect(
      (
        await db.query(
          "select article_id,source_fingerprint from article_product_publication_receipts",
        )
      ).rows,
    ).toEqual([{ article_id: aid, source_fingerprint: binding.fingerprint }]);
    await expect(
      rpc("omni_article_skill_finish", [
        claim.id,
        claim.lease_token,
        "passed",
        JSON.stringify(verdict),
      ]),
    ).rejects.toThrow(/skill_review_lease_lost/);
    await db.exec("set role authenticated");
    try {
      await expect(rpc("omni_article_skill_claim")).rejects.toThrow(/permission denied/i);
    } finally {
      await db.exec("reset role");
    }
  });
});
describe("article review activation", () => {
  it("never claims or requests a model when either flag is absent or dry run is active", async () => {
    const rpc = vi.fn(),
      request = vi.fn(),
      db = { rpc } as unknown as Parameters<typeof reviewNextArticleSkill>[0];
    for (const env of [
      {},
      { ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1" },
      { ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1" },
      {
        ILWIR_ARTICLE_SKILL_REVIEW_ENABLED: "1",
        ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1",
        ILWIR_AGENT_DRY_RUN: "1",
      },
    ]) {
      expect(
        await reviewNextArticleSkill(db, { ...env, LOVABLE_API_KEY: "fixture" }, request),
      ).toMatchObject({ state: "disabled" });
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
