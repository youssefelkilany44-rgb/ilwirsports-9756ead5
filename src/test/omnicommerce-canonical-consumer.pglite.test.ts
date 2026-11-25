import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
let db: PGlite;
const pid = "22222222-2222-4222-8222-222222222222";
const actor = "11111111-1111-4111-8111-111111111111";
const event = (id: string, revision: number, type = "product.published") =>
  db.query(
    "INSERT INTO event_source VALUES($1,$2,1,'product',$3,$4::bigint,'tx-'||($4::bigint)::text,clock_timestamp(),'key-'||($4::bigint)::text,'{}')",
    [id, type, pid, revision],
  );
async function rpc(name: string, args: unknown[]) {
  const sql =
    "SELECT public." + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") AS result";
  return (await db.query<{ result: any }>(sql, args)).rows[0].result;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE TABLE products(id uuid PRIMARY KEY,status text,is_active bool,catalog_visible bool,archived_at timestamptz,early_access_until timestamptz,draft_of uuid);
 CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text);
 CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,status text);
 CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid);
 CREATE TABLE product_packages(id uuid PRIMARY KEY,product_id uuid);
 CREATE TABLE store_audit_log(id uuid PRIMARY KEY,entity_id uuid,entity text,action text,created_at timestamptz);
 CREATE TABLE article_product_event_receipts(event_id uuid PRIMARY KEY,product_id uuid,consumed_at timestamptz,outcome text);
 CREATE TABLE event_source(event_id uuid PRIMARY KEY,event_type text,schema_version smallint,aggregate_kind text,aggregate_id uuid,aggregate_revision bigint,transaction_identity text,occurred_at timestamptz,idempotency_key text,payload jsonb);
 CREATE VIEW store_omni_events_v1 AS SELECT * FROM event_source;
 INSERT INTO products VALUES ('${pid}','published',true,true,null,null,null);`);
  await db.exec(
    readFileSync("supabase/migrations/20261124183050_omnicommerce_workflows.sql", "utf8"),
  );
  await db.exec(readFileSync("specs/omnicommerce-agent04-growth/canonical-consumer.sql", "utf8"));
  const w = await rpc("omni_workflow_control", [
    actor,
    "create",
    JSON.stringify({
      request_id: crypto.randomUUID(),
      name: "Publication",
      trigger: "product.published",
      condition: "product_public",
      actions: ["catalog_snapshot"],
    }),
  ]);
  await rpc("omni_workflow_control", [
    actor,
    "activate",
    JSON.stringify({ request_id: crypto.randomUUID(), id: w.id, version: 1 }),
  ]);
});
afterAll(async () => {
  await db?.close();
});
describe("Agent02 canonical view consumer (contract fixture)", () => {
  it("claims committed events and drops superseded revisions", async () => {
    const old = crypto.randomUUID(),
      latest = crypto.randomUUID();
    await event(old, 1);
    await event(latest, 2);
    const { claims } = await rpc("omni_growth_claim_events", [20]);
    expect(claims).toHaveLength(2);
    const a = claims.find((x: any) => x.event_id === old),
      b = claims.find((x: any) => x.event_id === latest);
    expect(await rpc("omni_growth_dispatch_event", [old, a.lease_token])).toMatchObject({
      state: "stale",
    });
    expect(await rpc("omni_growth_dispatch_event", [latest, b.lease_token])).toMatchObject({
      state: "completed",
      workflow_runs_enqueued: 1,
      article_research: "research_queued",
    });
    expect(await rpc("omni_growth_dispatch_event", [latest, b.lease_token])).toMatchObject({
      state: "lease_lost",
    });
    expect((await rpc("omni_growth_claim_events", [20])).claims).toHaveLength(0);
  });
  it("reclaims expired lease without accepting stale worker token", async () => {
    const id = crypto.randomUUID();
    await event(id, 3);
    const a = (await rpc("omni_growth_claim_events", [20])).claims[0];
    await db.query(
      "UPDATE omni_growth_event_deliveries SET lease_until=now()-interval '1 second' WHERE event_id=$1",
      [id],
    );
    const b = (await rpc("omni_growth_claim_events", [20])).claims[0];
    expect(b.attempts).toBe(2);
    expect(b.lease_token).not.toBe(a.lease_token);
    expect(await rpc("omni_growth_dispatch_event", [id, a.lease_token])).toMatchObject({
      state: "lease_lost",
    });
    expect(await rpc("omni_growth_dispatch_event", [id, b.lease_token])).toMatchObject({
      state: "completed",
    });
  });
  it("dead-letters repeated failed dispatch and denies browser roles", async () => {
    const id = crypto.randomUUID();
    await event(id, 4);
    let claim = (await rpc("omni_growth_claim_events", [20])).claims[0];
    await db.query("UPDATE event_source SET transaction_identity='different' WHERE event_id=$1", [
      id,
    ]);
    for (let i = 1; i <= 3; i++) {
      expect(await rpc("omni_growth_dispatch_event", [id, claim.lease_token])).toMatchObject({
        state: i === 3 ? "dead_letter" : "retry_wait",
      });
      if (i < 3) {
        await db.query(
          "UPDATE omni_growth_event_deliveries SET available_at=now() WHERE event_id=$1",
          [id],
        );
        claim = (await rpc("omni_growth_claim_events", [20])).claims[0];
      }
    }
    await db.exec("SET ROLE authenticated");
    await expect(rpc("omni_growth_claim_events", [20])).rejects.toThrow(/permission denied/i);
    await db.exec("RESET ROLE");
  });
  it("delivers same-transaction siblings and fences execution by canonical mode", async () => {
    for (const trigger of ["product.updated", "price.changed"]) {
      const w = await rpc("omni_workflow_control", [
        actor,
        "create",
        JSON.stringify({
          request_id: crypto.randomUUID(),
          name: trigger,
          trigger,
          condition: "product_public",
          actions: ["catalog_snapshot"],
        }),
      ]);
      await rpc("omni_workflow_control", [
        actor,
        "activate",
        JSON.stringify({ request_id: crypto.randomUUID(), id: w.id, version: 1 }),
      ]);
    }
    const a = crypto.randomUUID(),
      b = crypto.randomUUID();
    await event(a, 5, "product.updated");
    await event(b, 6, "price.changed");
    await db.query(
      "UPDATE event_source SET transaction_identity='same-transaction' WHERE event_id IN ($1,$2)",
      [a, b],
    );
    const { claims } = await rpc("omni_growth_claim_events", [20]);
    for (const claim of claims) {
      expect(
        await rpc("omni_growth_dispatch_event", [claim.event_id, claim.lease_token]),
      ).toMatchObject({ state: "completed", workflow_runs_enqueued: 1 });
    }
    expect(await rpc("omni_workflow_tick", [20, true])).toMatchObject({ completed: 0 });
    expect(await rpc("omni_workflow_tick", [20, false])).toMatchObject({ completed: 2 });
    expect(await rpc("omni_workflow_tick", [20, false])).toMatchObject({ completed: 0 });
  });
  it("keeps dispatch evidence separate from retryable action execution", async () => {
    const id = crypto.randomUUID();
    await event(id, 7, "product.updated");
    const claim = (await rpc("omni_growth_claim_events", [20])).claims[0];
    expect(await rpc("omni_growth_dispatch_event", [id, claim.lease_token])).toMatchObject({
      state: "completed",
      workflow_runs_enqueued: 1,
    });
    await db.exec("ALTER TABLE products RENAME TO products_unavailable");
    try {
      await rpc("omni_workflow_tick", [20, false]);
      expect(
        (
          await db.query("SELECT state FROM omni_workflow_runs WHERE event_key=$1", [
            "canonical:" + id,
          ])
        ).rows[0],
      ).toMatchObject({ state: "retry_wait" });
      expect(
        (await db.query("SELECT state FROM omni_growth_event_deliveries WHERE event_id=$1", [id]))
          .rows[0],
      ).toMatchObject({ state: "completed" });
    } finally {
      await db.exec("ALTER TABLE products_unavailable RENAME TO products");
    }
    await db.query("UPDATE omni_workflow_runs SET next_attempt_at=now() WHERE event_key=$1", [
      "canonical:" + id,
    ]);
    expect(await rpc("omni_workflow_tick", [20, false])).toMatchObject({ completed: 1 });
    expect(
      (
        await db.query("SELECT state FROM omni_workflow_runs WHERE event_key=$1", [
          "canonical:" + id,
        ])
      ).rows[0],
    ).toMatchObject({ state: "completed" });
  });
});
