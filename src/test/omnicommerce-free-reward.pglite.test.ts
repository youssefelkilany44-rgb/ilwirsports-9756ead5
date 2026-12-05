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
    await db.exec(events[1]);
    for (const m of [
      "20261127100500_omnicommerce_free_reward_core",
      "20261127100600_omnicommerce_free_reward_issued_terms",
    ])
      await db.exec(migration(m));
    await db.exec(events[2]);
    await db.exec(
      "ALTER TABLE store_audit_log ADD COLUMN created_at timestamptz DEFAULT now(); ALTER TABLE payments ADD COLUMN currency text DEFAULT 'MYR';",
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
    // Use the exact R102 table, private simulation predicate and compatibility view.
    const sandbox=migration("20261128140000_spec028_sandbox_store_isolation");
    const start=sandbox.indexOf("CREATE TABLE public.store_sandbox_simulations_v1 (");
    const grantStart=sandbox.indexOf("GRANT EXECUTE ON FUNCTION public.is_store_sandbox_simulation_v1",start);
    const end=sandbox.indexOf(";",grantStart)+1;
    if(start<0||end<=start)throw Error("Missing R102 simulation authority");
    await db.exec(sandbox.slice(start,end));
    const vs=sandbox.indexOf("CREATE VIEW public.store_sandbox_welcome_blocking_orders_v1");
    const ve=sandbox.indexOf("CREATE FUNCTION",vs);
    await db.exec(sandbox.slice(vs,ve));
    await db.exec(migration("20261128213500_spec038_reward_sandbox_convergence"));
    await db.exec(migration("20261128214500_spec038_canonical_event_scope"));
    await db.exec("CREATE VIEW store_public_products AS SELECT id,billing_model,catalog_visible,price_cents,currency,product_kind,early_access_until,false AS preorder FROM products WHERE is_active AND status='published' AND archived_at IS NULL AND draft_of IS NULL AND catalog_visible; CREATE VIEW store_public_product_variants AS SELECT id,product_id,price_cents,greatest(coalesce(stock,0)-coalesce(reserved,0),0) AS available FROM product_variants;");
    await db.exec(migration("20261128215500_spec038_public_free_reward_offer"));
    await db.exec(migration("20261205130000_free_reward_powerup_custom_lines_v1"));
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
    await expect(rpc("store_public_free_reward_offer_v1",[source])).rejects.toThrow(/permission denied/i);
    await db.exec("reset role; set role anon;");
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toBeNull();
    await service();
    const args = [admin, source, null, JSON.stringify(policy), "a".repeat(64)];
    expect(await rpc("configure_commerce_free_reward_v1", args)).toMatchObject({ replayed: false });
    expect(await rpc("configure_commerce_free_reward_v1", args)).toMatchObject({ replayed: true });
    await db.exec("reset role; set role anon;");
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toEqual({percent:10,expiry_days:30});
    expect(await rpc("store_public_free_reward_offer_v1",[product])).toBeNull();
    await expect(db.exec("select * from commerce_free_reward_policies")).rejects.toThrow(/permission denied/i);
    await db.exec("reset role;");
    await db.query("update product_variants set price_cents=500 where id=$1",[variant]);
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toBeNull();
    await db.query("update product_variants set price_cents=1000 where id=$1",[variant]);
    await db.query("update product_variants set stock=0 where id=$1",[variant]);
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toBeNull();
    await db.query("update product_variants set stock=100 where id=$1",[variant]);
    await db.query("update commerce_free_reward_policies set enabled=false where source_product_id=$1",[source]);
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toBeNull();
    await db.query("update commerce_free_reward_policies set enabled=true where source_product_id=$1",[source]);
    await db.query("update products set catalog_visible=false where id=$1",[source]);
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toBeNull();
    await db.query("update products set catalog_visible=true where id=$1",[source]);
    await db.query("update products set catalog_visible=false where id=$1",[product]);
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toBeNull();
    await db.query("update products set catalog_visible=true where id=$1",[product]);
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toEqual({percent:10,expiry_days:30});
    await service();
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
    await db.exec("reset role;");
    // Genuine RM0 claim remains non-blocking; explicit sandbox simulation is also exempt.
    const historical = "00000000-0000-4000-8000-000000000008";
    await db.query("insert into orders(id,user_id,status,payment_mode,total_cents) values ($1,$2,'paid','sandbox',1000)",[historical,user]);
    await db.query("insert into store_sandbox_simulations_v1(order_id) values ($1)",[historical]);
    const blocking=async()=> (await db.query<{n:number}>("select count(*)::int n from commerce_welcome_blocking_orders_v1 where user_id=$1",[user])).rows[0].n;
    expect(await blocking()).toBe(0);
    expect((await db.query<{n:number}>("select count(*)::int n from store_sandbox_welcome_blocking_orders_v1 where user_id=$1",[user])).rows[0].n).toBe(0);
    // A contradictory monetary record is not treated as a legitimate free claim.
    await db.query("update orders set reward_amount_cents=1 where id=$1",[claim.order_id]);
    expect(await blocking()).toBe(1);
    await db.query("update orders set reward_amount_cents=0 where id=$1",[claim.order_id]);
    // Merely setting a payment mode to sandbox is not a simulation exemption.
    await db.query("delete from store_sandbox_simulations_v1 where order_id=$1",[historical]);
    expect(await blocking()).toBe(1);
    await db.query("insert into store_sandbox_simulations_v1(order_id) values ($1)",[historical]);
    expect(await blocking()).toBe(0);
    await account(user);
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
    expect(JSON.stringify(events)).not.toMatch(/user_id|email_hash|unit_cost|ILWIR-/);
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
        evidence: "record_only_reward",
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
    await db.exec("reset role; set role authenticated;");
    expect(await rpc("store_public_free_reward_offer_v1",[source])).toEqual({percent:5,expiry_days:30});
    await service();
    expect(
      await rpc("commerce_free_reward_quote_v1", [user, JSON.stringify(lines), "MYR"]),
    ).toMatchObject({ status: "available", amount_cents: 100, percent: 10 });
    await db.exec("reset role;");
    expect(
      (await db.query<{ n: number }>("select count(*)::int as n from commerce_free_reward_grants"))
        .rows[0].n,
    ).toBe(1);
    // Exercise the actual two finalizers, not just a string/quote comparison.
    await service();
    const reward=await rpc<Record<string,any>>("commerce_free_reward_quote_v1",[user,JSON.stringify(lines),"MYR"]);
    expect(reward).toMatchObject({status:"available",percent:10,amount_cents:100});
    const normalLine={...lines[0],product_kind:"physical",preorder:false,inventory_policy:"stock",base_line_cents:1000,product_discount_cents:0,eligible_line_cents:1000};
    const normal={quote_version:"2026-09-06.1",quote_hash:"a".repeat(64),currency:"MYR",lines:[normalLine],
      order_discounts:[{rule_id:"welcome:free-claim:"+reward.grant_id,source:"welcome",amount_cents:100}],
      product_discounts:[],shipping_discounts:[],base_subtotal_cents:1000,eligible_order_subtotal_cents:1000,
      shipping_cents:0,shipping_discount_cents:0,tax_cents:0,grand_total_cents:900,payable_shipping_cents:0,merchandise_total_cents:900,
      membership_snapshot:{tier:"free",welcome_eligible:false},free_reward:{grant_id:reward.grant_id,policy_revision:reward.policy_revision,effective_policy_revision:reward.effective_policy_revision,percent:reward.percent,code:reward.code}};
    const personal={...normal,quote_version:"2026-09-27.2",quote_hash:"b".repeat(64),lines:[{...normalLine,line_key:"b".repeat(64),customization:{schema_version:1,config_revision:"00000000-0000-4000-8000-0000000000aa",restock_policy:"blank_only_v1"}}]};
    const first="00000000-0000-4000-8000-000000000009",second="00000000-0000-4000-8000-000000000010";
    await db.exec("reset role;");
    for(const [id,quote] of [[first,normal],[second,personal]] as const){
      await db.query("insert into orders(id,user_id,payment_mode,total_cents) values ($1,$2,'sandbox',900)",[id,user]);
      const line=quote.lines[0] as {line_key?:string;customization?:unknown};
      await db.query("insert into order_items(order_id,variant_id,quantity,unit_price_cents,line_key,customer_input_snapshot) values ($1,$2,1,1000,$3,$4::jsonb)",[id,variant,line.line_key??"",line.customization?JSON.stringify(line.customization):null]);
    }
    await service();
    expect(await rpc("finalize_commerce_quote",[first,JSON.stringify(normal)])).toEqual(normal);
    expect(await rpc("finalize_commerce_quote",[first,JSON.stringify(normal)])).toEqual(normal);
    await expect(rpc("finalize_personalized_commerce_quote",[second,JSON.stringify(personal)])).rejects.toThrow(/COMMERCE_FREE_REWARD_UNAVAILABLE|COMMERCE_WELCOME_ALREADY_USED/);
    await db.exec("reset role;");
    expect((await db.query<{n:number}>("select count(*)::int n from commerce_welcome_claims where user_id=$1",[user])).rows[0].n).toBe(1);
    expect((await db.query<{n:number}>("select reserved n from product_variants where id=$1",[variant])).rows[0].n).toBe(1);
    expect((await db.query<{signup_discount_pct:number}>("select signup_discount_pct from orders where id=$1",[first])).rows[0].signup_discount_pct).toBe(10);
    await db.query("update orders set status='cancelled' where id=$1",[first]);
    await service();
    // Owner decision 2026-12-05: customized (name/number printing) lines ARE
    // eligible for the reward code. Cancellation releases the grant, and the
    // personalized cart then redeems it through the personalized finalizer.
    expect(await rpc("commerce_free_reward_quote_v1",[user,JSON.stringify(lines),"MYR"])).toMatchObject({status:"available",amount_cents:100});
    expect(await rpc("finalize_personalized_commerce_quote",[second,JSON.stringify(personal)])).toEqual(personal);
    expect(await rpc("finalize_personalized_commerce_quote",[second,JSON.stringify(personal)])).toEqual(personal);
    await db.exec("reset role;");
    expect((await db.query<{n:number}>("select count(*)::int n from commerce_welcome_claims where user_id=$1",[user])).rows[0].n).toBe(1);
    expect((await db.query<{n:number}>("select reserved n from product_variants where id=$1",[variant])).rows[0].n).toBe(1);
    expect((await db.query<{signup_discount_pct:number}>("select signup_discount_pct from orders where id=$1",[second])).rows[0].signup_discount_pct).toBe(10);
    await db.query("update orders set status='cancelled' where id=$1",[second]);
    expect((await db.query<{n:number}>("select count(*)::int n from commerce_welcome_claims where user_id=$1",[user])).rows[0].n).toBe(0);
    expect((await db.query<{n:number}>("select reserved n from product_variants where id=$1",[variant])).rows[0].n).toBe(0);
    // A no-grant customer's original first-purchase rule remains valid for the
    // personalized finalizer, including an exact replay and common ledger fence.
    const third="00000000-0000-4000-8000-000000000011";
    const fourth="00000000-0000-4000-8000-000000000012";
    const {free_reward:_ignored,...legacy}=personal;
    const legacyPersonal={...legacy,order_discounts:[{rule_id:"welcome:first-purchase",source:"welcome",amount_cents:100}]};
    const {free_reward:_unused,...legacyNormalBase}=normal;
    const legacyNormal={...legacyNormalBase,order_discounts:legacyPersonal.order_discounts};
    for(const [id,quote] of [[third,legacyPersonal],[fourth,legacyNormal]] as const){
      await db.query("insert into orders(id,user_id,payment_mode,total_cents) values ($1,$2,'sandbox',900)",[id,other]);
      const line=quote.lines[0] as {line_key?:string;customization?:unknown};
      await db.query("insert into order_items(order_id,variant_id,quantity,unit_price_cents,line_key,customer_input_snapshot) values ($1,$2,1,1000,$3,$4::jsonb)",[id,variant,line.line_key??"",line.customization?JSON.stringify(line.customization):null]);
    }
    await service();
    expect(await rpc("finalize_personalized_commerce_quote",[third,JSON.stringify(legacyPersonal)])).toEqual(legacyPersonal);
    expect(await rpc("finalize_personalized_commerce_quote",[third,JSON.stringify(legacyPersonal)])).toEqual(legacyPersonal);
    await expect(rpc("finalize_commerce_quote",[fourth,JSON.stringify(legacyNormal)])).rejects.toThrow("COMMERCE_WELCOME_ALREADY_USED");
    await db.exec("reset role;");
    expect((await db.query<{order_id:string}>("select order_id from commerce_welcome_claims where user_id=$1",[other])).rows[0].order_id).toBe(third);
    expect((await db.query<{n:number}>("select reserved n from product_variants where id=$1",[variant])).rows[0].n).toBe(1);
    expect((await db.query<{signup_discount_pct:number}>("select signup_discount_pct from orders where id=$1",[third])).rows[0].signup_discount_pct).toBe(10);
  });

  it("applies the code to power-ups and to mixed blank/custom carts", async () => {
    const power = "00000000-0000-4000-8000-000000000013";
    const powerVariant = "00000000-0000-4000-8000-000000000014";
    const user3 = "00000000-0000-4000-8000-000000000015";
    await db.exec("reset role;");
    await db.query("insert into auth.users values ($1)", [user3]);
    // Power-ups are intentionally NOT catalog_visible; the code must still apply.
    await db.query(
      "insert into products(id,billing_model,product_kind,price_cents,currency,catalog_visible) values ($1,'one_time','power_up',2900,'MYR',false)",
      [power],
    );
    await db.query(
      "insert into product_variants(id,product_id,stock,price_cents) values ($1,$2,1000000,2900)",
      [powerVariant, power],
    );
    await service();
    const selector = { version: 1, product_ids: [product, power], collection_ids: [] };
    const r = await rpc<{ scope: unknown; targets: Array<{ variant_id: string }> }>(
      "resolve_commerce_free_reward_scope_v1",
      [admin, source, JSON.stringify(selector), "MYR"],
    );
    expect(r.targets).toHaveLength(2);
    await db.exec("reset role;");
    const saved = (
      await db.query<{ revision: string }>(
        "select revision from commerce_free_reward_policies where source_product_id=$1",
        [source],
      )
    ).rows[0];
    const policy = {
      enabled: true,
      percent: 10,
      expiry_days: 30,
      currency: "MYR",
      min_margin_bps: 1000,
      cost_evidence: "Fixture approved costs",
      scope: r.scope,
      targets: [
        { variant_id: variant, unit_cost_cents: 500 },
        { variant_id: powerVariant, unit_cost_cents: 0 },
      ],
    };
    await service();
    expect(
      await rpc("configure_commerce_free_reward_v1", [
        admin,
        source,
        saved.revision,
        JSON.stringify(policy),
        "d".repeat(64),
      ]),
    ).toMatchObject({ replayed: false });
    // A fresh claimer is issued the widened terms.
    await account(user3);
    const claim = await rpc<{ order_id: string }>("claim_free_product", [
      source,
      sourceVariant,
      null,
      "{}",
      "reward-test-claim-powerup-scope",
    ]);
    expect(claim.order_id).toBeTruthy();
    await service();
    // A power-up-only cart redeems the code despite the product being hidden
    // from the catalog (catalog_visible=false).
    const powerLines = [
      { variant_id: powerVariant, product_id: power, quantity: 1, unit_price_cents: 2900, currency: "MYR" },
    ];
    expect(
      await rpc("commerce_free_reward_quote_v1", [user3, JSON.stringify(powerLines), "MYR"]),
    ).toMatchObject({ status: "available", amount_cents: 290 });
    // A blank and a customized line of the SAME variant co-exist and both discount.
    const custom = {
      schema_version: 1,
      config_revision: "00000000-0000-4000-8000-0000000000aa",
      restock_policy: "blank_only_v1",
    };
    const mixed = [
      { variant_id: variant, product_id: product, quantity: 1, unit_price_cents: 1000, currency: "MYR" },
      {
        variant_id: variant,
        product_id: product,
        quantity: 1,
        unit_price_cents: 1000,
        currency: "MYR",
        line_key: "c".repeat(64),
        customization: custom,
      },
    ];
    expect(
      await rpc("commerce_free_reward_quote_v1", [user3, JSON.stringify(mixed), "MYR"]),
    ).toMatchObject({ status: "available", amount_cents: 200 });
    // Malformed customization shapes stay refused.
    const badCustom = [{ ...mixed[1], customization: { schema_version: 2 } }];
    expect(
      await rpc("commerce_free_reward_quote_v1", [user3, JSON.stringify(badCustom), "MYR"]),
    ).toMatchObject({ status: "ineligible_cart", amount_cents: 0 });
    const orphanKey = [{ ...mixed[0], line_key: "c".repeat(64) }];
    expect(
      await rpc("commerce_free_reward_quote_v1", [user3, JSON.stringify(orphanKey), "MYR"]),
    ).toMatchObject({ status: "ineligible_cart", amount_cents: 0 });
    // Gift lines stay refused.
    const gift = [{ ...powerLines[0], gift_offer_id: "00000000-0000-4000-8000-000000000016" }];
    expect(
      await rpc("commerce_free_reward_quote_v1", [user3, JSON.stringify(gift), "MYR"]),
    ).toMatchObject({ status: "ineligible_cart", amount_cents: 0 });
    // A hidden PHYSICAL product is still refused: the catalog gate relaxes only
    // for power-ups.
    await db.exec("reset role;");
    await db.query("update products set catalog_visible=false where id=$1", [product]);
    await service();
    expect(
      await rpc("commerce_free_reward_quote_v1", [user3, JSON.stringify([mixed[0]]), "MYR"]),
    ).toMatchObject({ status: "ineligible_cart", amount_cents: 0 });
    await db.exec("reset role;");
    await db.query("update products set catalog_visible=true where id=$1", [product]);
  });
});
