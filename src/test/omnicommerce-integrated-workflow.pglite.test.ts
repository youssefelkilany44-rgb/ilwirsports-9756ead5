import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { workflowInventorySchema } from "../lib/omni-workflow-policy";
import { runGrowthWorkflowTick } from "../lib/omni-workflow-runtime.server";

const actor = "11111111-1111-4111-8111-111111111111";
const pid = "22222222-2222-4222-8222-222222222222";
const migrations = [
  "20261124102700_omnicommerce_article_product_event_receipts",
  "20261124183050_omnicommerce_workflows",
  "20261124223200_omnicommerce_canonical_event_producer",
  "20261124223300_omnicommerce_canonical_event_consumer",
];
let db: PGlite;
async function rpc<T>(name: string, args: unknown[] = []): Promise<T> {
  const placeholders = args.map((_, i) => "$" + (i + 1)).join(",");
  return (
    await db.query<{ result: T }>(
      "select public." + name + "(" + placeholders + ") as result",
      args,
    )
  ).rows[0].result;
}
function control<T>(op: string, body: Record<string, unknown> = {}) {
  return rpc<T>("omni_workflow_control", [
    actor,
    op,
    JSON.stringify({ request_id: crypto.randomUUID(), ...body }),
  ]);
}
describe("canonical commerce event workflow integration", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(
      "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
    );
    await db.exec(
      readFileSync("src/test/fixtures/omnicommerce-event-native-bootstrap.sql", "utf8"),
    );
    await db.exec(
      "ALTER TABLE products ADD COLUMN early_access_until timestamptz; ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now(); CREATE TABLE user_roles(user_id uuid,role text); INSERT INTO user_roles VALUES ('" +
        actor +
        "','admin'); CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text); CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,status text);",
    );
    for (const m of migrations)
      await db.exec(readFileSync("supabase/migrations/" + m + ".sql", "utf8"));
  });
  afterAll(async () => {
    await db?.close();
  });
  it("executes atomic producer, leased consumer, activation fence, typed workflow receipt and replay", async () => {
    await expect(
      rpc("omni_workflow_control", ["99999999-9999-4999-8999-999999999999", "list", "{}"]),
    ).rejects.toThrow();
    const w = await control<{ id: string }>("create", {
      name: "Publication",
      trigger: "product.published",
      condition: "product_public",
      actions: ["catalog_snapshot"],
    });
    await control("activate", { id: w.id, version: 1 });
    await db.query(
      "insert into products(id,product_kind,status,is_active,catalog_visible,price_cents,currency,title,slug) values($1,'physical','draft',false,false,1000,'MYR','Fixture','fixture')",
      [pid],
    );
    await db.query(
      "update products set status='published',is_active=true,catalog_visible=true where id=$1",
      [pid],
    );
    const events = await rpc<{ claims: { event_id: string; lease_token: string }[] }>(
      "omni_growth_claim_events",
      [20],
    );
    const e = (
      await db.query<{ event_id: string }>(
        "select event_id from store_omni_events_v1 where event_type='product.published'",
      )
    ).rows[0];
    const claim = events.claims.find((c) => c.event_id === e.event_id);
    expect(claim).toBeDefined();
    const args = [e.event_id, claim!.lease_token];
    expect(await rpc("omni_growth_dispatch_event", args)).toMatchObject({
      state: "completed",
      workflow_runs_enqueued: 1,
      article_research: "research_queued",
    });
    expect(await rpc("omni_growth_dispatch_event", args)).toMatchObject({ state: "lease_lost" });
    expect(await rpc("omni_workflow_tick", [20, false, false])).toMatchObject({ completed: 0 });
    expect(await rpc("omni_workflow_tick", [20, false, true])).toMatchObject({ completed: 1 });
    expect(await rpc("omni_workflow_tick", [20, false, true])).toMatchObject({ completed: 0 });
    const inv = workflowInventorySchema.parse(await control("list"));
    expect(inv.runs.filter((r) => r.workflow_id === w.id)).toHaveLength(1);
    expect(inv.runs.find((r) => r.workflow_id === w.id)?.steps[0].result).toMatchObject({
      public_products: 1,
    });
    expect((await db.query("select * from article_agent_memory")).rows).toHaveLength(1);
    expect((await db.query("select * from articles")).rows).toHaveLength(0);
    const before = (await db.query("select event_id from store_omni_events_v1")).rows;
    await db.exec("begin;update products set price_cents=2000 where id='" + pid + "';rollback;");
    expect((await db.query("select event_id from store_omni_events_v1")).rows).toEqual(before);
    await db.exec("set role authenticated");
    try {
      await expect(rpc("omni_growth_claim_events", [20])).rejects.toThrow(/permission denied/i);
    } finally {
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    try {
      await expect(db.exec("delete from omni_workflow_runs")).rejects.toThrow(/permission denied/i);
    } finally {
      await db.exec("reset role");
    }
  });
});
describe("hosted worker flags", () => {
  it("does not call RPC during dry-run or disabled execution", async () => {
    const rpc = vi.fn();
    const db = { rpc } as unknown as Parameters<typeof runGrowthWorkflowTick>[0];
    await runGrowthWorkflowTick(db, {}, false);
    await runGrowthWorkflowTick(
      db,
      { ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1", ILWIR_OMNI_WORKFLOWS_ENABLED: "1" },
      true,
    );
    expect(rpc).not.toHaveBeenCalled();
  });
  it("keeps scheduled workflows independent from disabled event replay", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { state: "busy" }, error: null });
    const db = { rpc } as unknown as Parameters<typeof runGrowthWorkflowTick>[0];
    expect(
      await runGrowthWorkflowTick(db, { ILWIR_OMNI_WORKFLOWS_ENABLED: "1" }, false),
    ).toMatchObject({ events: { state: "disabled" }, workflows: { state: "busy" } });
    expect(rpc).toHaveBeenCalledWith("omni_workflow_tick", {
      p_limit: 20,
      p_legacy_events: true,
      p_events_enabled: false,
    });
  });
  it("fails closed on malformed canonical claims", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { state: "claimed", claims: [{ event_id: "bad", lease_token: "bad" }] },
      error: null,
    });
    const db = { rpc } as unknown as Parameters<typeof runGrowthWorkflowTick>[0];
    expect(
      await runGrowthWorkflowTick(
        db,
        { ILWIR_OMNI_CANONICAL_EVENTS_ENABLED: "1", ILWIR_AGENT_PRODUCT_EVENT_RECONCILIATION: "1" },
        false,
      ),
    ).toMatchObject({ events: { state: "unavailable" }, workflows: { state: "disabled" } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
