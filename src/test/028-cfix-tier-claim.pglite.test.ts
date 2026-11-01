// Execute the shipped claim function as its real calling roles against disposable
// PostgreSQL tables. This is local evidence, not proof of a live DB migration.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const migrations = join(root, "supabase", "migrations");
const user = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const product = "33333333-3333-4333-8333-333333333333";
const variant = "44444444-4444-4444-8444-444444444444";
const otherProduct = "55555555-5555-4555-8555-555555555555";
const otherVariant = "66666666-6666-4666-8666-666666666666";
const newMigration = join(migrations, "20261101104000_product_tier_claim_guard.sql");
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.claim_sub', true), '')::uuid
    $$;
    create type public.membership_tier as enum ('free','plus','pro','elite');
    create table public.memberships (
      id uuid default gen_random_uuid(), user_id uuid, tier public.membership_tier,
      status text, period_start timestamptz, period_end timestamptz
    );
    create table public.products (
      id uuid primary key, metadata jsonb, is_active boolean, status text, catalog_visible boolean,
      billing_model text, product_kind text, price_cents bigint, free_claim_limit int,
      preorder boolean, currency text, title text
    );
    create table public.product_variants (
      id uuid primary key, product_id uuid, price_cents bigint, stock int, reserved int,
      size text, color text
    );
    create table public.orders (
      id uuid default gen_random_uuid() primary key, user_id uuid, status text, currency text,
      payment_mode text, subtotal_cents bigint, shipping_cents bigint, total_cents bigint,
      shipping_name text, shipping_phone text, shipping_address text, shipping_city text,
      shipping_postcode text, shipping_country text, guest_email text, guest_token uuid,
      guest_expires_at timestamptz
    );
    create table public.order_items (
      order_id uuid, variant_id uuid, product_title text, variant_label text, unit_price_cents bigint,
      quantity int, line_key text, customer_input_snapshot jsonb
    );
    create table public.free_claims (
      id uuid default gen_random_uuid(), product_id uuid, variant_id uuid, user_id uuid,
      email_hash text, idempotency_key text unique, order_id uuid
    );
    create table public.product_entitlements (id uuid default gen_random_uuid(), order_id uuid);
    create function public.activate_xp_boosts_for_order(uuid) returns void language plpgsql as $$ begin return; end $$;
    create function public.grant_product_entitlements_for_order(uuid) returns void language plpgsql as $$ begin return; end $$;
  `);
  const membershipMigration = readFileSync(join(migrations, "20260914070000_membership_tier_owner_guard.sql"), "utf8");
  const definition = membershipMigration.match(/create or replace function public\.get_active_membership_tier\([\s\S]*?\$\$;/i)?.[0];
  if (!definition) throw new Error("Membership resolver definition missing");
  await db.exec(definition);
  // The RED run executes the existing authority. Once present, the new
  // migration replaces it, including its actual grants and transaction.
  await db.exec(readFileSync(join(migrations, "20261009200100_s019_power_up_free_claim.sql"), "utf8"));
  if (existsSync(newMigration)) await db.exec(readFileSync(newMigration, "utf8"));
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    reset role;
    delete from public.order_items; delete from public.product_entitlements;
    delete from public.free_claims; delete from public.orders;
    delete from public.product_variants; delete from public.products; delete from public.memberships;
    select set_config('test.claim_sub', '', false);
  `);
});

afterAll(async () => { await db?.close(); });

async function seed(metadata: unknown, tier: string | null = null, periodEnd = "now() + interval '1 day'") {
  await db.query(`insert into public.products values ($1, $2::jsonb, true, 'published', true, 'free',
      'digital_download', 0, 20, false, 'MYR', 'Free item')`,
    [product, metadata === undefined ? null : JSON.stringify(metadata)]);
  await db.query(`insert into public.product_variants values ($1, $2, 0, 10, 0, null, null)`, [variant, product]);
  if (tier) {
    await db.query(`insert into public.memberships (user_id, tier, status, period_end)
      values ($1, $2::membership_tier, 'active', ${periodEnd})`, [user, tier]);
  }
}

async function callClaim(options: {
  uid?: string | null; productId?: string; variantId?: string; key?: string; email?: string;
} = {}) {
  await db.query("select set_config('test.claim_sub', $1, false)", [options.uid ?? ""]);
  await db.exec(options.uid ? "set role authenticated" : "set role service_role");
  try {
    const result = await db.query<{ result: { order_id: string; guest_token: string | null } }>(
      "select public.claim_free_product($1, $2, $3, '{}'::jsonb, $4) as result",
      [options.productId ?? product, options.variantId ?? variant, options.email ?? "guest@example.test", options.key ?? "test-key"],
    );
    await db.exec("reset role");
    return result;
  } catch (error) {
    // An explicit transaction is aborted after an RPC exception; its caller
    // rolls back to a savepoint before issuing any more statements.
    try { await db.exec("reset role"); } catch { /* preserve the RPC error */ }
    throw error;
  }
}

async function orderCount() {
  const result = await db.query<{ count: number }>("select count(*)::int as count from public.orders");
  return result.rows[0].count;
}

// This inspects locks held by the real RPC within an open transaction. PGlite
// has one connection; it cannot prove that another PostgreSQL session waits.
async function holderLockHeld(productId: string, holder: string): Promise<boolean> {
  const result = await db.query<{ held: boolean }>(`
    select exists (
      select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
      and objsubid = 2 and granted
      and classid = hashtext('free_claim_product:' || $1::text)::oid
      and objid = hashtext($2::text)::oid
    ) as held
  `, [productId, holder]);
  return result.rows[0].held;
}

describe("028 direct free-claim RPC tier guard", () => {
  it("keeps the authenticated RPC granted, service guest path granted, and anon revoked", async () => {
    const result = await db.query<{ auth: boolean; service: boolean; anon: boolean }>(`
      select has_function_privilege('authenticated', 'public.claim_free_product(uuid,uuid,text,jsonb,text)', 'execute') as auth,
             has_function_privilege('service_role', 'public.claim_free_product(uuid,uuid,text,jsonb,text)', 'execute') as service,
             has_function_privilege('anon', 'public.claim_free_product(uuid,uuid,text,jsonb,text)', 'execute') as anon
    `);
    expect(result.rows[0]).toEqual({ auth: true, service: true, anon: false });
  });

  it.each([undefined, null, {}, { tier_restriction: "none" }])("retains unrestricted guest claims: %j", async (metadata) => {
    await seed(metadata);
    const result = await callClaim();
    expect(result.rows[0].result.order_id).toBeTruthy();
    expect(result.rows[0].result.guest_token).toBeTruthy();
  });

  it.each([
    ["plus_only", null, null], ["plus_only", "free", user],
    ["pro_only", "plus", user], ["elite_only", "pro", user],
  ] as const)("refuses direct %s claim for insufficient %s", async (restriction, tier, uid) => {
    await seed({ tier_restriction: restriction }, tier);
    await expect(callClaim({ uid })).rejects.toThrow("FREE_CLAIM_MEMBERSHIP_REQUIRED");
    expect(await orderCount()).toBe(0);
  });

  it.each([
    ["plus_only", "plus"], ["plus_only", "elite"], ["pro_only", "pro"],
    ["pro_only", "elite"], ["elite_only", "elite"],
  ] as const)("permits eligible %s claim by %s", async (restriction, tier) => {
    await seed({ tier_restriction: restriction }, tier);
    expect((await callClaim({ uid: user })).rows[0].result.order_id).toBeTruthy();
    expect(await orderCount()).toBe(1);
  });

  it("does not count an expired paid membership", async () => {
    await seed({ tier_restriction: "plus_only" }, "elite", "now() - interval '1 day'");
    await expect(callClaim({ uid: user })).rejects.toThrow("FREE_CLAIM_MEMBERSHIP_REQUIRED");
    expect(await orderCount()).toBe(0);
  });

  it.each(["unknown", null, 1, {}, ["plus_only"]])("fails closed for malformed restriction %j", async (restriction) => {
    await seed({ tier_restriction: restriction }, "elite");
    await expect(callClaim({ uid: user })).rejects.toThrow("FREE_CLAIM_RESTRICTION_UNAVAILABLE");
    expect(await orderCount()).toBe(0);
  });

  it.each(["invalid metadata", 1, []])("fails closed for malformed metadata container %j", async (metadata) => {
    await seed(metadata, "elite");
    await expect(callClaim({ uid: user })).rejects.toThrow("FREE_CLAIM_RESTRICTION_UNAVAILABLE");
    expect(await orderCount()).toBe(0);
  });

  it("fails closed if the authoritative membership read errors", async () => {
    await seed({ tier_restriction: "plus_only" }, "elite");
    await db.exec("alter table public.memberships rename to memberships_offline");
    try {
      await expect(callClaim({ uid: user })).rejects.toThrow();
      expect(await orderCount()).toBe(0);
    } finally { await db.exec("alter table public.memberships_offline rename to memberships"); }
  });

  it("lets the original holder recover an existing claim after membership expires", async () => {
    await seed({ tier_restriction: "pro_only" }, "pro");
    const first = await callClaim({ uid: user, key: "original" });
    await db.exec("update public.memberships set period_end = now() - interval '1 day'");
    const replay = await callClaim({ uid: user, key: "original" });
    expect(replay.rows[0].result.order_id).toBe(first.rows[0].result.order_id);
    expect(await orderCount()).toBe(1);
  });

  it("does not replay another holder's restricted order using an unrestricted product and the same key", async () => {
    await seed({ tier_restriction: "pro_only" }, "pro");
    await callClaim({ uid: user, key: "original" });
    await db.query(`insert into public.products values ($1, '{}'::jsonb, true, 'published', true,
      'free', 'digital_download', 0, 20, false, 'MYR', 'Other item')`, [otherProduct]);
    await db.query("insert into public.product_variants values ($1, $2, 0, 10, 0, null, null)", [otherVariant, otherProduct]);
    await expect(callClaim({ uid: other, productId: otherProduct, variantId: otherVariant, key: "original" }))
      .rejects.toThrow("FREE_CLAIM_IDEMPOTENCY_CONFLICT");
    expect(await orderCount()).toBe(1);
  });

  it("binds guest replay to its original email and does not reveal the token to another guest", async () => {
    await seed({});
    const first = await callClaim({ key: "guest-key", email: "guest@example.test" });
    const replay = await callClaim({ key: "guest-key", email: " GUEST@example.test " });
    expect(replay.rows[0].result).toEqual(first.rows[0].result);
    await expect(callClaim({ key: "guest-key", email: "other@example.test" }))
      .rejects.toThrow("FREE_CLAIM_IDEMPOTENCY_CONFLICT");
    expect(await orderCount()).toBe(1);
  });

  it("holds a product-and-user transaction lock for an authenticated claim", async () => {
    await seed({ tier_restriction: "plus_only" }, "plus");
    await db.exec("begin");
    try {
      await callClaim({ uid: user, key: "user-lock" });
      expect(await holderLockHeld(product, `user:${user}`)).toBe(true);
      expect(await holderLockHeld(product, `user:${other}`)).toBe(false);
      expect(await holderLockHeld(otherProduct, `user:${user}`)).toBe(false);
    } finally { await db.exec("rollback"); }
  });

  it("holds the product-and-normalized-email transaction lock for a guest", async () => {
    await seed({});
    const email = " Guest@Example.test ";
    const hashed = await db.query<{ holder: string }>(`
      select 'email:' || encode(sha256(convert_to(lower(btrim($1::text)), 'UTF8')), 'hex') as holder
    `, [email]);
    await db.exec("begin");
    try {
      await callClaim({ key: "guest-lock", email });
      expect(await holderLockHeld(product, hashed.rows[0].holder)).toBe(true);
      expect(await holderLockHeld(otherProduct, hashed.rows[0].holder)).toBe(false);
    } finally { await db.exec("rollback"); }
  });

  it("enforces a one-claim limit across distinct keys for the same member", async () => {
    await seed({}, "plus");
    await db.exec("update public.products set free_claim_limit = 1");
    await callClaim({ uid: user, key: "member-first" });
    await expect(callClaim({ uid: user, key: "member-second" })).rejects.toThrow("FREE_CLAIM_LIMIT");
    expect(await orderCount()).toBe(1);
  });

  it("enforces a one-claim limit across distinct keys and email casing for the same guest", async () => {
    await seed({});
    await db.exec("update public.products set free_claim_limit = 1");
    await callClaim({ key: "guest-first", email: "guest@example.test" });
    await expect(callClaim({ key: "guest-second", email: " Guest@Example.test " })).rejects.toThrow("FREE_CLAIM_LIMIT");
    expect(await orderCount()).toBe(1);
  });

  it.each(["repeatable read", "serializable"])(
    "refuses new claims under %s, where the locked count can use an older snapshot",
    async (isolation) => {
      await seed({});
      await db.exec(`begin isolation level ${isolation}`);
      try {
        const setting = await db.query<{ level: string }>("select current_setting('transaction_isolation') as level");
        expect(setting.rows[0].level).toBe(isolation);
        await db.exec("savepoint claim_attempt");
        await expect(callClaim({ key: "isolation-new" })).rejects.toThrow("FREE_CLAIM_ISOLATION_UNSUPPORTED");
        await db.exec("rollback to savepoint claim_attempt");
        expect(await orderCount()).toBe(0);
      } finally { await db.exec("rollback"); }
    },
  );

  it("still recovers an existing authorized claim under repeatable read", async () => {
    await seed({});
    const first = await callClaim({ key: "isolation-replay" });
    await db.exec("begin isolation level repeatable read");
    try {
      const replay = await callClaim({ key: "isolation-replay" });
      expect(replay.rows[0].result).toEqual(first.rows[0].result);
      expect(await orderCount()).toBe(1);
    } finally { await db.exec("rollback"); }
  });
});
