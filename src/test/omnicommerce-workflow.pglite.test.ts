import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
// These fixture projections are selected explicitly by each test query.
type FixtureRow = {
  id: string;
  state: string;
  test_mode: boolean;
  steps: Array<{ action: string; result: Record<string, unknown> }>;
  attempt_history: unknown[];
  attempts: number;
  acknowledged_at: string | null;
  n: number;
  runs: FixtureRow[];
  next_cursor: { before_created_at: string; before_id: string };
  budget: { version: number };
  version: number;
};
let db: PGlite;
const actor = "11111111-1111-4111-8111-111111111111";
const sql = readFileSync("supabase/migrations/20261124183050_omnicommerce_workflows.sql", "utf8");
const config = {
  name: "Daily health",
  trigger: "daily",
  condition: "always",
  actions: ["catalog_snapshot", "article_snapshot"],
};
async function rpc(name: string, args: unknown[] = []) {
  const slots = args.map((_, i) => "$" + (i + 1)).join(",");
  return (await db.query<{ result: FixtureRow }>(`select public.${name}(${slots}) as result`, args))
    .rows[0].result;
}
const ctl = (op: string, body: object = {}) =>
  rpc("omni_workflow_control", [
    actor,
    op,
    JSON.stringify({ request_id: crypto.randomUUID(), ...body }),
  ]);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE TABLE user_roles(user_id uuid,role text);
 INSERT INTO user_roles VALUES ('11111111-1111-4111-8111-111111111111','admin'),('99999999-9999-4999-8999-999999999999','admin');
 CREATE TABLE products(id uuid PRIMARY KEY,status text,is_active bool,catalog_visible bool,archived_at timestamptz,early_access_until timestamptz,draft_of uuid,slug text,product_kind text DEFAULT 'physical');
 CREATE TABLE product_packages(id uuid PRIMARY KEY,product_id uuid,price_cents integer);
 CREATE TABLE product_variants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid,stock integer,reserved integer,price_cents integer,package_id uuid);
 CREATE TABLE orders(id uuid PRIMARY KEY,status text,payment_mode text,created_at timestamptz,total_cents integer,commerce_quote jsonb,refund_of_order_id uuid,currency text DEFAULT 'MYR');
 CREATE TABLE order_items(order_id uuid,variant_id uuid);
 CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,status text,amount_cents integer,currency text DEFAULT 'MYR');
 CREATE TABLE refund_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid,status text,provider_ref text,settled_at timestamptz);
 CREATE TABLE article_agent_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),status text,run_day date);
 CREATE TABLE articles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid,status text,metadata jsonb);
 CREATE TABLE article_agent_memory(topic_key text PRIMARY KEY,kind text,state text,source_ids jsonb,last_action text,last_reason text);
 CREATE TABLE store_audit_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),action text,entity text,entity_id uuid,created_at timestamptz DEFAULT clock_timestamp());
 CREATE TABLE article_product_event_receipts(event_id uuid PRIMARY KEY,product_id uuid,consumed_at timestamptz,outcome text);
 INSERT INTO products VALUES ('22222222-2222-4222-8222-222222222222','published',true,true,null,null,null);`);
  await db.exec(sql);
});
afterAll(async () => {
  await db?.close();
});
describe("persistent workflows", () => {
  it("denies browser roles and rejects arbitrary action", async () => {
    await db.exec("SET ROLE authenticated");
    await expect(ctl("create", config)).rejects.toThrow(/permission denied/i);
    await expect(db.exec("select * from omni_workflow_runs")).rejects.toThrow(/permission denied/i);
    await db.exec("RESET ROLE");
    await expect(ctl("create", { ...config, actions: ["send_http"] })).rejects.toThrow(
      /invalid_config/i,
    );
  });
  it("replays commands and rejects changed payloads using the same key", async () => {
    const request_id = crypto.randomUUID();
    const a = await ctl("create", { ...config, request_id });
    expect(await ctl("create", { ...config, request_id })).toEqual(a);
    expect(await ctl("receipt", { request_id })).toMatchObject({ state: "recorded", receipt: a });
    expect(
      await rpc("omni_workflow_control", [
        "99999999-9999-4999-8999-999999999999",
        "receipt",
        JSON.stringify({ request_id }),
      ]),
    ).toEqual({ state: "not_found" });
    await expect(ctl("create", { ...config, name: "Changed", request_id })).rejects.toThrow(
      /idempotency_conflict/i,
    );
  });
  it("creates drafts, validates versions, runs a sandbox test, activates and executes once per day", async () => {
    const draft = await ctl("create", config);
    expect(draft.state).toBe("draft");
    const id = draft.id;
    await expect(ctl("activate", { id, version: 0 })).rejects.toThrow(/conflict/i);
    const job = await ctl("test", { id, version: 1 });
    expect(job.state).toBe("queued");
    await rpc("omni_workflow_tick", [20]);
    let rows = (
      await db.query<FixtureRow>(
        "select state,steps,test_mode from omni_workflow_runs where workflow_id=$1",
        [id],
      )
    ).rows;
    expect(rows[0]).toMatchObject({ state: "completed", test_mode: true });
    expect(rows[0].steps[0]).toMatchObject({
      action: "catalog_snapshot",
      result: { public_products: 1 },
    });
    const active = await ctl("activate", { id, version: 1 });
    expect(active.state).toBe("active");
    await rpc("omni_workflow_tick", [20]);
    await rpc("omni_workflow_tick", [20]);
    rows = (
      await db.query<FixtureRow>(
        "select state,steps,test_mode from omni_workflow_runs where workflow_id=$1",
        [id],
      )
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => !r.test_mode)[0].state).toBe("completed");
    await ctl("pause", { id, version: 2 });
    await expect(ctl("edit", { id, version: 2, ...config })).rejects.toThrow(/conflict/i);
  });
  it("retries failed SQL steps with backoff, records dead letter, supports cancellation", async () => {
    const w = await ctl("create", config);
    const job = await ctl("test", { id: w.id, version: 1 });
    await db.exec("alter table products rename to broken_products");
    try {
      for (let i = 0; i < 3; i++) {
        await rpc("omni_workflow_tick", [20]);
        await db.query("update omni_workflow_runs set next_attempt_at=now() where id=$1", [job.id]);
      }
      const row = (
        await db.query<FixtureRow>(
          "select state,attempts,last_error,steps,failed_action,attempt_history from omni_workflow_runs where id=$1",
          [job.id],
        )
      ).rows[0];
      expect(row).toMatchObject({
        state: "dead_letter",
        attempts: 3,
        last_error: "action_failed",
        steps: [],
        failed_action: "catalog_snapshot",
      });
      expect(row.attempt_history).toHaveLength(3);
    } finally {
      await db.exec("alter table broken_products rename to products");
    }
    const ack = await ctl("acknowledge", { id: job.id });
    expect(ack.acknowledged_at).toBeTruthy();
    const retried = await ctl("retry", { id: job.id });
    expect(retried).toMatchObject({
      state: "queued",
      retry_of: job.id,
      test_mode: true,
      attempts: 0,
    });
    await expect(ctl("retry", { id: job.id })).rejects.toThrow(/retry_not_eligible/);
    await rpc("omni_workflow_tick", [20]);
    expect(
      (await db.query<FixtureRow>("select state from omni_workflow_runs where id=$1", [retried.id]))
        .rows[0].state,
    ).toBe("completed");
    expect(
      (await db.query<FixtureRow>("select state from omni_workflow_runs where id=$1", [job.id]))
        .rows[0].state,
    ).toBe("dead_letter");
    const next = await ctl("test", { id: w.id, version: 1 });
    await ctl("cancel", { id: next.id });
    await rpc("omni_workflow_tick", [20]);
    expect(
      (await db.query<FixtureRow>("select state from omni_workflow_runs where id=$1", [next.id]))
        .rows[0].state,
    ).toBe("cancelled");
  });
  it("consumes a product event once and never writes manual article content", async () => {
    const w = await ctl("create", {
      name: "Product research",
      trigger: "product.published",
      condition: "product_public",
      actions: ["article_research"],
    });
    await ctl("activate", { id: w.id, version: 1 });
    await db.exec(
      "WITH a AS (INSERT INTO store_audit_log(action,entity,entity_id) VALUES('product.publish','products','22222222-2222-4222-8222-222222222222') RETURNING id,entity_id) INSERT INTO article_product_event_receipts SELECT id,entity_id,clock_timestamp(),'research_queued' FROM a",
    );
    await rpc("omni_workflow_tick", [20]);
    await rpc("omni_workflow_tick", [20]);
    expect(
      (
        await db.query<FixtureRow>(
          "select state,steps from omni_workflow_runs where workflow_id=$1",
          [w.id],
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (await db.query<FixtureRow>("select last_action from article_agent_memory")).rows,
    ).toEqual([{ last_action: "product_published" }]);
  });
  it("skips delayed historical and superseded events, and does not mutate research in tests", async () => {
    const pid = "33333333-3333-4333-8333-333333333333";
    await db.query(
      "insert into products(id,status,is_active,catalog_visible,archived_at) values($1,'published',true,true,null)",
      [pid],
    );
    await db.query(
      "insert into store_audit_log(action,entity,entity_id,created_at) values('product.publish','products',$1,now()-interval '1 day')",
      [pid],
    );
    const w = await ctl("create", {
      name: "New product event",
      trigger: "product.published",
      condition: "product_public",
      actions: ["article_research"],
    });
    await ctl("activate", { id: w.id, version: 1 });
    await db.query(
      "insert into article_product_event_receipts select id,entity_id,clock_timestamp(),'research_queued' from store_audit_log where entity_id=$1",
      [pid],
    );
    const test = await ctl("test", { id: w.id, version: 2, product_id: pid });
    await rpc("omni_workflow_tick", [20]);
    expect(
      (await db.query<FixtureRow>("select steps from omni_workflow_runs where id=$1", [test.id]))
        .rows[0].steps[0].result.outcome,
    ).toBe("would_queue");
    expect(
      (
        await db.query("select topic_key from article_agent_memory where topic_key=$1", [
          "product:" + pid,
        ])
      ).rows,
    ).toHaveLength(0);
    await db.query(
      "WITH a AS (INSERT INTO store_audit_log(action,entity,entity_id) VALUES('product.publish','products',$1) RETURNING id,entity_id) INSERT INTO article_product_event_receipts SELECT id,entity_id,clock_timestamp(),'research_queued' FROM a",
      [pid],
    );
    await db.query(
      "insert into store_audit_log(action,entity,entity_id,created_at) values('product.unpublish','products',$1,clock_timestamp()+interval '1 second')",
      [pid],
    );
    await rpc("omni_workflow_tick", [20]);
    expect(
      (
        await db.query<FixtureRow>(
          "select state,last_error from omni_workflow_runs where workflow_id=$1 and not test_mode",
          [w.id],
        )
      ).rows,
    ).toEqual([{ state: "skipped", last_error: "stale_event" }]);
  });
  it("executes real internal inventory, price, payment and article diagnostics without mutations", async () => {
    const pid = "22222222-2222-4222-8222-222222222222",
      pkg = "44444444-4444-4444-8444-444444444444",
      oid = "55555555-5555-4555-8555-555555555555";
    await db.query("insert into product_packages values($1,$2,1000)", [pkg, pid]);
    await db.query(
      "insert into product_variants(product_id,stock,reserved,price_cents,package_id) values($1,4,2,1100,$2),($1,null,0,1000,$2)",
      [pid, pkg],
    );
    await db.query(
      "insert into orders(id,status,payment_mode,created_at,total_cents,commerce_quote) values($1,'paid','live',now()-interval '1 minute',1000,'{}')",
      [oid],
    );
    await db.exec(
      "insert into orders(id,status,payment_mode,created_at,total_cents) values(gen_random_uuid(),'paid','live',now()-interval '1 minute',2000)",
    );
    await db.exec(
      "insert into article_agent_runs(status,run_day) values('failed',(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)",
    );
    const w = await ctl("create", {
      name: "Internal operational health",
      trigger: "daily",
      condition: "always",
      actions: [
        "inventory_snapshot",
        "price_parity_snapshot",
        "order_ledger_snapshot",
        "article_job_snapshot",
      ],
    });
    const job = await ctl("test", { id: w.id, version: 1 });
    await rpc("omni_workflow_tick", [20]);
    const steps = (
      await db.query<FixtureRow>("select steps from omni_workflow_runs where id=$1", [job.id])
    ).rows[0].steps;
    expect(steps[0].result).toMatchObject({
      variants: 2,
      low_stock_variants: 1,
      unknown_stock_or_reserved: 1,
    });
    expect(steps[1].result).toMatchObject({ price_mismatches: 1, unknown_package_or_price: 0 });
    expect(steps[2].result).toMatchObject({ orders: 1, paid_without_matching_capture: 1 });
    expect(steps[3].result).toMatchObject({ runs: 1, failed: 1 });
    expect((await db.query<FixtureRow>("select count(*)::int as n from payments")).rows[0].n).toBe(
      0,
    );
  });
  it("paginates exact cursor and enforces persistent budget without losing queued work", async () => {
    const one = await ctl("list", { limit: 2 });
    expect(one.runs).toHaveLength(2);
    expect(one.next_cursor).toBeTruthy();
    const two = await ctl("list", { limit: 2, ...one.next_cursor });
    expect(
      two.runs.every((r: FixtureRow) => !one.runs.some((x: FixtureRow) => x.id === r.id)),
    ).toBe(true);
    const failures = await ctl("list", { state: "dead_letter" });
    expect(failures.runs.every((r: FixtureRow) => r.state === "dead_letter")).toBe(true);
    const b = await ctl("budget", {
      version: one.budget.version,
      daily_attempt_limit: 1,
      max_per_tick: 1,
    });
    const w = await ctl("create", config),
      job = await ctl("test", { id: w.id, version: 1 });
    expect(await rpc("omni_workflow_tick", [20])).toMatchObject({ state: "budget_exhausted" });
    expect(
      (await db.query<FixtureRow>("select state from omni_workflow_runs where id=$1", [job.id]))
        .rows[0].state,
    ).toBe("queued");
    await expect(
      ctl("budget", { version: one.budget.version, daily_attempt_limit: 200, max_per_tick: 20 }),
    ).rejects.toThrow(/conflict/);
    await ctl("budget", { version: b.version, daily_attempt_limit: 200, max_per_tick: 20 });
    await rpc("omni_workflow_tick", [20]);
    expect(
      (await db.query<FixtureRow>("select state from omni_workflow_runs where id=$1", [job.id]))
        .rows[0].state,
    ).toBe("completed");
  });
});
