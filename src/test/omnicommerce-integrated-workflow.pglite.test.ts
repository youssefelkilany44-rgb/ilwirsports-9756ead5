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
    await db.exec("ALTER TABLE orders ADD COLUMN payment_mode text;");
    const sandbox=readFileSync("supabase/migrations/20261128140000_spec028_sandbox_store_isolation.sql","utf8");
    const start=sandbox.indexOf("CREATE TABLE public.store_sandbox_simulations_v1 (");
    const grant=sandbox.indexOf("GRANT EXECUTE ON FUNCTION public.is_store_sandbox_simulation_v1",start);
    if(start<0||grant<start)throw Error("Missing exact R102 simulation authority");
    await db.exec(sandbox.slice(start,sandbox.indexOf(";",grant)+1));
    await db.exec(readFileSync("supabase/migrations/20261128214500_spec038_canonical_event_scope.sql","utf8"));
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
  it("keeps recorded sandbox, free and ambiguous order events out of live workflows", async()=>{
    const w=await control<{id:string}>("create",{name:"Live order events",trigger:"order.created",condition:"always",actions:["catalog_snapshot"]});
    await control("activate",{id:w.id,version:1});
    const rows=[
      {id:"44444444-4444-4444-8444-444444444441",mode:"sandbox",total:1000,want:"record_only_non_live"},
      {id:"44444444-4444-4444-8444-444444444442",mode:"free",total:0,want:"record_only_non_live"},
      {id:"44444444-4444-4444-8444-444444444443",mode:null,total:1000,want:"record_only_non_live"},
      {id:"44444444-4444-4444-8444-444444444444",mode:"live",total:1000,want:"dispatch_only_not_publication_or_provider_delivery"},
      {id:"44444444-4444-4444-8444-444444444445",mode:"live",total:1000,want:"record_only_non_live"},
      {id:"44444444-4444-4444-8444-444444444446",mode:"live",total:0,want:"unverified_source"},
      {id:"44444444-4444-4444-8444-444444444447",mode:"live",total:1000,want:"dispatch_only_not_publication_or_provider_delivery"},
    ];
    for(const row of rows)await db.query("insert into orders(id,status,total_cents,currency,commerce_quote,payment_mode) values($1,'pending',$2,'MYR','{}',$3)",[row.id,row.total,row.mode]);
    // Contradictory legacy row carrying a simulation marker must still fail closed.
    await db.query("insert into store_sandbox_simulations_v1(order_id) values($1)",[rows[4].id]);
    const events=(await db.query<{event_id:string;aggregate_id:string}>("select event_id,aggregate_id from store_omni_events_v1 where event_type='order.created'")).rows;
    expect(events).toHaveLength(7);
    const batch=await rpc<{claims:{event_id:string;lease_token:string}[]}>("omni_growth_claim_events",[20]);
    for(const row of rows){
      const event=events.find(e=>e.aggregate_id===row.id)!;
      const claim=batch.claims.find(c=>c.event_id===event.event_id)!;
      expect(claim).toBeDefined();
      expect(await rpc("omni_growth_dispatch_event",[event.event_id,claim.lease_token])).toMatchObject({state:"completed",workflow_runs_enqueued:row.want.startsWith("dispatch_only")?1:0,evidence:row.want});
      expect(await rpc("omni_growth_dispatch_event",[event.event_id,claim.lease_token])).toMatchObject({state:"lease_lost"});
    }
    expect((await db.query("select id from omni_workflow_runs where workflow_id=$1",[w.id])).rows).toHaveLength(2);
    // Scope can change between enqueue and execution; no queued action may escape.
    await db.query("insert into store_sandbox_simulations_v1(order_id) values($1)",[rows[6].id]);
    expect(await rpc("omni_workflow_tick",[20,false,true])).toMatchObject({completed:1,skipped:1});
    expect((await db.query("select state,last_error from omni_workflow_runs where workflow_id=$1 order by state",[w.id])).rows).toEqual([{state:"completed",last_error:null},{state:"skipped",last_error:"event_scope_not_dispatchable"}]);
    await db.exec("set role authenticated");
    try{await expect(rpc("omni_growth_event_scope_v1",["order",rows[3].id,"order.created",JSON.stringify({order_id:rows[3].id})])).rejects.toThrow(/permission denied/i);}
    finally{await db.exec("reset role");}
  });
  it("uses the linked order for payment, refund and entitlement events",async()=>{
    const types=["payment.updated","order.paid","refund.settled","entitlement.granted"];
    for(const trigger of types){
      const w=await control<{id:string}>("create",{name:trigger,trigger,condition:"always",actions:["catalog_snapshot"]});
      await control("activate",{id:w.id,version:1});
    }
    const modes=["sandbox","free","live"] as const;
    for(let i=0;i<modes.length;i++){
      const mode=modes[i],oid="55555555-5555-4555-8555-55555555555"+i,total=mode==="free"?0:1000;
      await db.query("insert into orders(id,status,total_cents,currency,commerce_quote,payment_mode) values($1,'pending',$2,'MYR','{}',$3)",[oid,total,mode]);
      await db.query("insert into payments(id,order_id,status,amount_cents) values($1,$2,'succeeded',$3)",[crypto.randomUUID(),oid,total]);
      await db.query("update orders set status='paid' where id=$1",[oid]);
      await db.query("insert into refund_requests(id,order_id,status,provider_ref,settled_at,amount_cents) values($1,$2,'refunded','fixture-provider-receipt',now(),$3)",[crypto.randomUUID(),oid,total]);
      await db.query("insert into product_entitlements(id,order_id,product_id,status) values($1,$2,$3,'active')",[crypto.randomUUID(),oid,pid]);
    }
    const all=(await db.query<{event_id:string;event_type:string;payload:{order_id:string}}>("select event_id,event_type,payload from store_omni_events_v1 where payload->>'order_id' like '55555555-%'")).rows;
    expect(all).toHaveLength(15);
    const batch=await rpc<{claims:{event_id:string;lease_token:string}[]}>("omni_growth_claim_events",[20]);
    for(const event of all){
      const c=batch.claims.find(x=>x.event_id===event.event_id);
      expect(c).toBeDefined();
      const live=event.payload.order_id.endsWith("2");
      expect(await rpc("omni_growth_dispatch_event",[c!.event_id,c!.lease_token])).toMatchObject({state:"completed",workflow_runs_enqueued:live?1:0,evidence:live?"dispatch_only_not_publication_or_provider_delivery":"record_only_non_live"});
    }
    expect(await rpc("omni_growth_event_scope_v1",["payment",crypto.randomUUID(),"payment.updated",JSON.stringify({order_id:"invalid"})])).toBe("unverified_source");
    expect(await rpc("omni_growth_event_scope_v1",["order",crypto.randomUUID(),"order.created",JSON.stringify({order_id:crypto.randomUUID()})])).toBe("unverified_source");
    expect(await rpc("omni_growth_event_scope_v1",["entitlement",crypto.randomUUID(),"entitlement.granted",JSON.stringify({order_id:crypto.randomUUID()})])).toBe("unverified_source");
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
