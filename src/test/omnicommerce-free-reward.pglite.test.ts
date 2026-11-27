import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const migration = (name: string) => read("supabase/migrations/" + name + ".sql");
const blocks = (path: string) =>
  Array.from(read(path).matchAll(/^q <<'SQL'\n([\s\S]*?)^SQL$/gm), (m) => m[1]);
const base = blocks("scripts/test-omnicommerce-free-reward-native-pg.sh");
const events = blocks("scripts/test-omnicommerce-free-reward-events-native-pg.sh");
const user = "00000000-0000-4000-8000-000000000001";
const admin = "00000000-0000-4000-8000-000000000002";
const product = "00000000-0000-4000-8000-000000000003";
const variant = "00000000-0000-4000-8000-000000000004";
const source = "00000000-0000-4000-8000-000000000005";
const sourceVariant = "00000000-0000-4000-8000-000000000006";
const other = "00000000-0000-4000-8000-000000000007";
let db: PGlite;
async function rpc<T>(name: string, args: unknown[] = []): Promise<T> {
  return (
    await db.query<{ result: T }>(
      "select public." + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") as result",
      args,
    )
  ).rows[0].result;
}
async function service() {
  await db.exec(
    "reset role; set role service_role; set request.jwt.claim.role='service_role'; set request.jwt.claim.sub='';",
  );
}
async function account(id: string) {
  await db.exec("reset role; set role authenticated; set request.jwt.claim.role='authenticated';");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
}
describe("free reward scope and receipt migrations (disposable SQL fixture)", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(read("src/test/fixtures/spec037-gift-native-bootstrap.sql"));
    await db.exec(base[0]);
    const inventory = migration("20260906112000_commerce_inventory_scope");
    for (const fn of [
      "reserve_commerce_quote_stock",
      "orders_release_reservation",
      "orders_decrement_stock_on_paid",
    ]) {
      const start = inventory.indexOf("CREATE OR REPLACE FUNCTION public." + fn + "(");
      const end = inventory.indexOf("END $$;", start) + "END $$;".length;
      if (start < 0 || end <= start) throw new Error("Missing actual inventory function: " + fn);
      await db.exec(inventory.slice(start, end));
    }
    await db.exec(
      "CREATE TRIGGER a_native_paid BEFORE UPDATE OF status ON orders FOR EACH ROW EXECUTE FUNCTION orders_decrement_stock_on_paid(); CREATE TRIGGER b_native_release BEFORE UPDATE OF status ON orders FOR EACH ROW EXECUTE FUNCTION orders_release_reservation();",
    );
    for (const m of [
      "20261123233000_spec037_gift_campaign_claims",
      "20261127100300_omnicommerce_welcome_eligibility",
      "20261127100400_omnicommerce_welcome_money_integrity",
    ])
      await db.exec(migration(m));
    await db.exec(base[1]);
    for (const m of [
      "20261127100500_omnicommerce_free_reward_core",
      "20261127100600_omnicommerce_free_reward_issued_terms",
    ])
      await db.exec(migration(m));
    await db.exec(events[2]);
    await db.exec(
      "ALTER TABLE products ADD COLUMN slug text; ALTER TABLE product_entitlements ADD COLUMN product_id uuid, ADD COLUMN status text; ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now(); ALTER TABLE payments ADD COLUMN currency text DEFAULT 'MYR';",
    );
    for (const m of [
      "20261124102700_omnicommerce_article_product_event_receipts",
      "20261124183050_omnicommerce_workflows",
      "20261124223200_omnicommerce_canonical_event_producer",
      "20261124223300_omnicommerce_canonical_event_consumer",
    ])
      await db.exec(migration(m));
    await db.exec(migration("20261127100700_omnicommerce_free_reward_scope"));
    await db.exec(migration("20261127100800_omnicommerce_free_reward_canonical_events"));
    await db.exec(migration("20261127100900_omnicommerce_free_reward_receipt"));
    await db.query("insert into auth.users values ($1),($2),($3)", [user, admin, other]);
    await db.query("insert into user_roles values ($1,'admin')", [admin]);
    await db.query(
      "insert into products(id,billing_model,product_kind,price_cents,currency) values ($1,'one_time','physical',1000,'MYR'),($2,'free','digital_download',0,'MYR')",
      [product, source],
    );
    await db.query(
      "insert into product_variants(id,product_id,stock,price_cents) values ($1,$2,100,1000),($3,$4,0,0)",
      [variant, product, sourceVariant, source],
    );
  }, 60000);
  afterAll(async () => {
    await db?.close();
  });
  it("resolves scope, persists only an approved exact revision and exposes an owned receipt", async () => {
    await service();
    const selector = { version: 1, product_ids: [product], collection_ids: [] };
    await expect(
      rpc("resolve_commerce_free_reward_scope_v1", [user, source, JSON.stringify(selector), "MYR"]),
    ).rejects.toThrow();
    const r = await rpc<{
      scope: unknown;
      targets: Array<{ variant_id: string; unit_cost_cents: null }>;
    }>("resolve_commerce_free_reward_scope_v1", [admin, source, JSON.stringify(selector), "MYR"]);
    expect(r.targets).toHaveLength(1);
    expect(r.targets[0]).toMatchObject({ variant_id: variant, unit_cost_cents: null });
    const policy = {
      enabled: true,
      percent: 10,
      expiry_days: 30,
      currency: "MYR",
      min_margin_bps: 1000,
      cost_evidence: "Fixture approved costs",
      scope: r.scope,
      targets: [{ variant_id: variant, unit_cost_cents: 500 }],
    };
    const args = [admin, source, null, JSON.stringify(policy), "a".repeat(64)];
    expect(await rpc("configure_commerce_free_reward_v1", args)).toMatchObject({ replayed: false });
    expect(await rpc("configure_commerce_free_reward_v1", args)).toMatchObject({ replayed: true });
    await expect(
      rpc("configure_commerce_free_reward_v1", [
        admin,
        source,
        null,
        JSON.stringify(policy),
        "b".repeat(64),
      ]),
    ).rejects.toThrow();
    await account(user);
    const claim = await rpc<{ order_id: string }>("claim_free_product", [
      source,
      sourceVariant,
      null,
      "{}",
      "reward-test-claim",
    ]);
    expect(
      await rpc("claim_free_product", [source, sourceVariant, null, "{}", "reward-test-claim"]),
    ).toEqual(claim);
    const receipt = await rpc("commerce_my_free_reward_receipt_v1", [claim.order_id]);
    expect(receipt).toMatchObject({
      state: "grant",
      status: "available",
      percent: 10,
      source_order_id: claim.order_id,
      claim_relation: "source_claim",
      cart_eligibility: "not_evaluated",
    });
    await expect(rpc("commerce_free_reward_quote_v1", [user, null, null])).rejects.toThrow();
    await account(other);
    expect(await rpc("commerce_my_free_reward_receipt_v1", [claim.order_id])).toEqual({
      state: "unavailable",
      cart_eligibility: "not_evaluated",
    });
    expect(await rpc("commerce_my_free_reward_receipt_v1", [null])).toMatchObject({
      state: "none",
    });
    await service();
    const lines = [
      {
        variant_id: variant,
        product_id: product,
        quantity: 1,
        unit_price_cents: 1000,
        currency: "MYR",
      },
    ];
    expect(
      await rpc("commerce_free_reward_quote_v1", [user, JSON.stringify(lines), "MYR"]),
    ).toMatchObject({ status: "available", amount_cents: 100, percent: 10 });
    await db.exec("reset role;");
    const events = (
      await db.query<{
        event_id: string;
        event_type: string;
        transaction_identity: string;
        payload: Record<string, unknown>;
      }>(
        "select event_id,event_type,transaction_identity,payload from store_omni_events_v1 where event_type in ('free_claim.created','reward.issued') order by event_type",
      )
    ).rows;
    expect(events.map((e) => e.event_type)).toEqual(["free_claim.created", "reward.issued"]);
    expect(events[0].transaction_identity).toBe(events[1].transaction_identity);
    expect(events[0].payload).toMatchObject({ order_id: claim.order_id });
    expect(events[1].payload).toMatchObject({ source_order_id: claim.order_id });
    expect(JSON.stringify(events)).not.toMatch(/user_id|email_hash|unit_cost|IFR-/);
    const batch = await rpc<{ claims: { event_id: string; lease_token: string }[] }>(
      "omni_growth_claim_events",
      [20],
    );
    for (const e of events) {
      const c = batch.claims.find((c) => c.event_id === e.event_id);
      expect(c).toBeDefined();
      expect(await rpc("omni_growth_dispatch_event", [c!.event_id, c!.lease_token])).toMatchObject({
        state: "completed",
        workflow_runs_enqueued: 0,
      });
    }
    const saved = (
      await db.query<{ revision: string }>(
        "select revision from commerce_free_reward_policies where source_product_id=$1",
        [source],
      )
    ).rows[0];
    await service();
    const changed = { ...policy, percent: 5 };
    await rpc("configure_commerce_free_reward_v1", [
      admin,
      source,
      saved.revision,
      JSON.stringify(changed),
      "c".repeat(64),
    ]);
    expect(
      await rpc("commerce_free_reward_quote_v1", [user, JSON.stringify(lines), "MYR"]),
    ).toMatchObject({ status: "available", amount_cents: 100, percent: 10 });
    await db.exec("reset role;");
    expect(
      (await db.query<{ n: number }>("select count(*)::int as n from commerce_free_reward_grants"))
        .rows[0].n,
    ).toBe(1);
  });
});
