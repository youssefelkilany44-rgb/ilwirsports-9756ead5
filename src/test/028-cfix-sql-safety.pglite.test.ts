/**
 * Runs both complete pending migrations on a disposable PGlite database.
 * pgcrypto encryption/decryption is real; Vault and surrounding tables are
 * minimal test fixtures. The decrypt wrapper counts calls without exposing codes.
 * This is local single-connection evidence, not live Supabase proof.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const migration = (file: string) => readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8");
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const OWNER = id(1), OTHER = id(2), ACTOR = id(3), PRODUCT = id(4), TOKEN = id(5), WRONG = id(6);
const ZERO = "00000000-0000-0000-0000-000000000000";
const TEST_KEY = "synthetic-test-vault-key";
const CODE = "SYNTHETIC-LICENSE-CODE";
const GUEST_EMAIL = "guest@example.test";
let db: PGlite;
let next = 100;

async function asRole<T extends Record<string, unknown>>(role: "service_role" | "authenticated" | "anon", sql: string, params: unknown[] = []) {
  await db.exec("SET ROLE " + role);
  try { return await db.query<T>(sql, params); } finally { await db.exec("RESET ROLE"); }
}

async function seedOrder(opts: { user?: string | null; expiry?: string | null; status?: string; locked?: boolean; guestEmail?: string | null } = {}) {
  const order = id(next++);
  await db.query(
    "INSERT INTO public.orders(id,user_id,status,guest_token,guest_expires_at,production_locked_at,production_locked_by,guest_email) VALUES ($1,$2,$3::public.order_status,$4,$5::timestamptz,CASE WHEN $6::boolean THEN now() ELSE NULL END,CASE WHEN $6::boolean THEN $7::uuid ELSE NULL END,$8)",
    [order, opts.user ?? null, opts.status ?? "paid", TOKEN, opts.expiry === undefined ? "2099-01-01T00:00:00Z" : opts.expiry, opts.locked ?? false, ACTOR, opts.guestEmail ?? null],
  );
  return order;
}

async function seedEntitlement(opts: { orderUser?: string | null; entUser?: string | null; expiry?: string | null; status?: string; guestOrigin?: boolean } = {}) {
  const guestOrigin = opts.guestOrigin ?? (opts.orderUser == null && opts.entUser == null);
  const order = await seedOrder({ user: opts.orderUser, expiry: opts.expiry, guestEmail: guestOrigin ? GUEST_EMAIL : null });
  const ent = id(next++), item = id(next++), variant = id(next++);
  await db.query("INSERT INTO public.product_variants(id,product_id) VALUES ($1,$2)", [variant, PRODUCT]);
  await db.query("INSERT INTO public.order_items(id,order_id,variant_id,quantity) VALUES ($1,$2,$3,1)", [item, order, variant]);
  await db.query(
    "INSERT INTO public.product_entitlements(id,product_id,order_id,order_item_id,user_id,status,email_hash) VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7::boolean THEN encode(sha256(convert_to(lower(btrim($8::text)),'UTF8')),'hex') ELSE NULL END)",
    [ent, PRODUCT, order, item, opts.entUser ?? null, opts.status ?? "active", guestOrigin, GUEST_EMAIL],
  );
  await db.query(
    "INSERT INTO public.product_license_codes(product_id,code_ciphertext,code_hash,status,entitlement_id) VALUES ($1,encode(extensions.pgp_sym_encrypt($2,$3),'base64'),$4,'assigned',$5)",
    [PRODUCT, CODE, TEST_KEY, ent, ent],
  );
  return { order, ent };
}

// Exercise the actual M5 grant before (or, for the legacy control, after) linkage.
async function grantGuestEntitlement(linkBeforeGrant = false) {
  const order = await seedOrder({ guestEmail: GUEST_EMAIL, status: linkBeforeGrant ? "paid" : "pending" });
  const variant = id(next++), item = id(next++);
  await db.query("UPDATE public.products SET metadata='{" + '\"digital_type\":\"license_code\"' + "}'::jsonb WHERE id=$1", [PRODUCT]);
  await db.query("INSERT INTO public.product_variants(id,product_id) VALUES ($1,$2)", [variant, PRODUCT]);
  await db.query("INSERT INTO public.order_items(id,order_id,variant_id) VALUES ($1,$2,$3)", [item, order, variant]);
  await db.query(
    "INSERT INTO public.product_license_codes(product_id,code_ciphertext,code_hash,status) VALUES ($1,encode(extensions.pgp_sym_encrypt($2,$3),'base64'),$4,'available')",
    [PRODUCT, CODE, TEST_KEY, item],
  );
  if (linkBeforeGrant) {
    await db.query("UPDATE public.orders SET user_id=$1 WHERE id=$2", [OWNER, order]);
    const granted = await asRole<{ result: number }>("service_role", "SELECT public.grant_product_entitlements_for_order($1::uuid) AS result", [order]);
    expect(granted.rows[0].result).toBe(1);
  } else {
    // The shipped paid-transition trigger invokes M5 inside this update.
    await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [order]);
  }
  const row = (await db.query<{ id: string; email_hash: string | null; user_id: string | null }>(
    "SELECT id,email_hash,user_id FROM public.product_entitlements WHERE order_id=$1", [order],
  )).rows[0];
  return { order, ent: row.id, emailHash: row.email_hash, entUser: row.user_id };
}

async function reveal(ent: string, caller: string | null, token: string | null, role: "service_role" | "authenticated" | "anon" = "service_role") {
  return (await asRole<{ result: { ok: boolean; code_error?: string; status?: string; license_code?: string | null; license_codes?: string[]; required_count?: number; allocated_count?: number } }>(
    role, "SELECT public.reveal_product_license_code($1::uuid,$2::uuid,$3::text) AS result", [ent, caller, token],
  )).rows[0].result;
}

async function decryptCount() {
  return Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM public.test_decrypt_calls")).rows[0].n);
}

async function expectDenied(ent: string, caller: string | null, token: string | null, code = "forbidden") {
  const before = await decryptCount();
  expect(await reveal(ent, caller, token)).toMatchObject({ ok: false, code_error: code });
  expect(await decryptCount()).toBe(before);
}

async function lock(actor: string | null, order: string, locked: boolean | null, role: "service_role" | "authenticated" | "anon" = "service_role") {
  return asRole(role, "SELECT public.admin_set_order_production_lock($1::uuid,$2::uuid,$3::boolean,$4::text)", [actor, order, locked, "fixture"]);
}

async function actorlessLock(order: string, locked: boolean | null) {
  return asRole("service_role", "SELECT public.admin_set_order_production_lock($1::uuid,$2::boolean,$3::text)", [order, locked, "fixture"]);
}

async function orderAndAudits(order: string) {
  const row = (await db.query<{ production_locked_at: string | null; production_locked_by: string | null }>(
    "SELECT production_locked_at,production_locked_by FROM public.orders WHERE id=$1", [order],
  )).rows[0];
  const audit = (await db.query<{ actor_id: string; action: string; resource_id: string; metadata: { locked: boolean } }>(
    "SELECT actor_id,action,resource_id,metadata FROM public.admin_audit_log WHERE resource_id=$1 ORDER BY id", [order],
  )).rows;
  return { row, audit };
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec([
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;",
    "CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA vault;",
    "CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
    "CREATE TABLE vault.decrypted_secrets(name text, decrypted_secret text);",
    "INSERT INTO vault.decrypted_secrets VALUES ('product_license_codes_key','synthetic-test-vault-key');",
    "CREATE FUNCTION vault.create_secret(text,text,text) RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'unexpected_vault_creation'; END $$;",
    "CREATE TYPE public.order_status AS ENUM ('pending','paid','packed','shipped','delivered','cancelled','refunded');",
    "CREATE TABLE public.orders(id uuid PRIMARY KEY,user_id uuid,status public.order_status NOT NULL,guest_token uuid,guest_expires_at timestamptz,guest_email text,updated_at timestamptz DEFAULT now());",
    "CREATE TABLE public.products(id uuid PRIMARY KEY,title text DEFAULT 'Fixture product',metadata jsonb,delivery_method text,product_kind text);",
    "CREATE TABLE public.product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES public.products(id));",
    "CREATE TABLE public.order_items(id uuid PRIMARY KEY,order_id uuid REFERENCES public.orders(id),variant_id uuid REFERENCES public.product_variants(id),product_title text DEFAULT 'Fixture product',quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0));",
    "CREATE TABLE public.product_entitlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid REFERENCES public.products(id),order_id uuid REFERENCES public.orders(id),order_item_id uuid UNIQUE,user_id uuid,email_hash text,status text,revoked_reason text,downloads_used int DEFAULT 0);",
    "CREATE TABLE public.admin_audit_log(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id uuid NOT NULL,action text,resource_type text,resource_id text,metadata jsonb);",
    "CREATE FUNCTION public.is_staff(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;",
  ].join("\n"));
  await db.exec(migration("20261101091000_order_production_lock.sql"));
  const entitlementMigration = migration("20261003101000_product_entitlements.sql");
  const revokeStart = entitlementMigration.indexOf("CREATE OR REPLACE FUNCTION public.revoke_product_entitlements_for_order(");
  const revokeMarker = "FOR EACH ROW EXECUTE FUNCTION public.orders_revoke_product_entitlements();";
  const revokeEnd = entitlementMigration.indexOf(revokeMarker, revokeStart);
  if (revokeStart < 0 || revokeEnd < 0) throw new Error("Refund entitlement trigger not found");
  await db.exec(entitlementMigration.slice(revokeStart, revokeEnd + revokeMarker.length));
  await db.exec(migration("20261101094000_product_license_codes.sql"));
  const triggerStart = entitlementMigration.indexOf("CREATE OR REPLACE FUNCTION public.orders_grant_product_entitlements()");
  const triggerMarker = "FOR EACH ROW EXECUTE FUNCTION public.orders_grant_product_entitlements();";
  const triggerEnd = entitlementMigration.indexOf(triggerMarker, triggerStart);
  if (triggerStart < 0 || triggerEnd < 0) throw new Error("Paid entitlement trigger not found");
  await db.exec(entitlementMigration.slice(triggerStart, triggerEnd + triggerMarker.length));
  await db.exec([
    "CREATE TABLE public.test_decrypt_calls(id bigint GENERATED ALWAYS AS IDENTITY);",
    "ALTER FUNCTION extensions.pgp_sym_decrypt(bytea,text) RENAME TO test_original_pgp_sym_decrypt;",
    "CREATE FUNCTION extensions.pgp_sym_decrypt(p_data bytea,p_key text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.test_decrypt_calls DEFAULT VALUES; RETURN extensions.test_original_pgp_sym_decrypt(p_data,p_key); END $$;",
    "INSERT INTO public.products(id,metadata,delivery_method,product_kind) VALUES ('" + PRODUCT + "','{}','download','digital_download');",
  ].join("\n"));
}, 30000);

beforeEach(async () => {
  await db.exec("DELETE FROM public.test_decrypt_calls; DELETE FROM public.product_license_codes; DELETE FROM public.product_entitlements; DELETE FROM public.order_items; DELETE FROM public.product_variants; DELETE FROM public.admin_audit_log; DELETE FROM public.orders; SELECT set_config('request.jwt.claim.sub','',false);");
});
afterAll(async () => { await db?.close(); });

type ListedLicense = { entitlement_id: string; title: string; status: string };
async function listLicenses(order: string, caller: string | null, token: string | null, role: "service_role" | "authenticated" | "anon" = "service_role") {
  const result = await asRole<{ result: { ok: boolean; code_error?: string; items?: ListedLicense[] } }>(
    role, "SELECT public.list_order_license_items($1::uuid,$2::uuid,$3::text) AS result", [order,caller,token],
  );
  return result.rows[0].result;
}

describe("R028-33 authorized license metadata list", () => {
  it("returns the same guest entitlement before, during and after account linking without decrypting", async () => {
    const { order, ent } = await grantGuestEntitlement();
    const expected = { ok: true, items: [{ entitlement_id: ent, title: "Fixture product", status: "active" }] };
    expect(await listLicenses(order, null, TOKEN)).toEqual(expected);
    await db.query("UPDATE public.orders SET user_id=$1 WHERE id=$2", [OWNER,order]);
    expect(await listLicenses(order, null, TOKEN)).toEqual(expected);
    await db.query("UPDATE public.product_entitlements SET user_id=$1 WHERE id=$2", [OWNER,ent]);
    expect(await listLicenses(order, null, TOKEN)).toEqual(expected);
    expect(await listLicenses(order, OWNER, null)).toEqual(expected);
    expect(await decryptCount()).toBe(0);
  });

  it("denies bad guest credentials and nonowners without exposing rows or decrypting", async () => {
    const { order } = await grantGuestEntitlement();
    for (const [caller, token] of [[null,null],[OTHER,null],[OTHER,WRONG],[null,WRONG]] as const) {
      expect(await listLicenses(order, caller, token)).toMatchObject({ ok: false, code_error: "forbidden" });
    }
    for (const expiry of [null,"2001-01-01T00:00:00Z"]) {
      await db.query("UPDATE public.orders SET guest_expires_at=$1::timestamptz WHERE id=$2", [expiry,order]);
      expect(await listLicenses(order, null, TOKEN)).toMatchObject({ ok: false, code_error: "forbidden" });
    }
    expect(await decryptCount()).toBe(0);
  });

  it("returns no rows to a token for a member-origin or differently-owned entitlement", async () => {
    const member = await seedEntitlement({ orderUser: OWNER, entUser: OWNER });
    await db.query("UPDATE public.orders SET guest_email=$1 WHERE id=$2", [GUEST_EMAIL,member.order]);
    await db.query("UPDATE public.products SET metadata=$1::jsonb WHERE id=$2", [JSON.stringify({ digital_type:"license_code" }),PRODUCT]);
    expect(await listLicenses(member.order, null, TOKEN)).toMatchObject({ ok: true, items: [] });
    const mismatch = await seedEntitlement({ guestOrigin:true, orderUser:OWNER, entUser:OTHER });
    expect(await listLicenses(mismatch.order, null, TOKEN)).toMatchObject({ ok: true, items: [] });
    expect(await decryptCount()).toBe(0);
  });

  it("lists awaiting stock, then removes it after refund without decrypting", async () => {
    const { order } = await makeUnitOrder(3, []);
    const ent = await paidEntitlement(order);
    expect(await listLicenses(order, null, TOKEN)).toEqual({
      ok:true, items:[{ entitlement_id:ent, title:"Fixture product", status:"awaiting_code" }],
    });
    await db.query("UPDATE public.orders SET status='refunded' WHERE id=$1", [order]);
    expect(await listLicenses(order, null, TOKEN)).toMatchObject({ ok:true, items:[] });
    expect(await decryptCount()).toBe(0);
  });

  it("does not list or decrypt an active entitlement on an unpaid order", async () => {
    const { order, ent } = await grantGuestEntitlement();
    await db.query("UPDATE public.orders SET status='pending' WHERE id=$1", [order]);
    expect(await listLicenses(order, null, TOKEN)).toEqual({ ok:true, items:[] });
    await expectDenied(ent, null, TOKEN, "license_not_paid");
  });

  it("uses a private shared entitlement predicate for listing and reveal", async () => {
    const signature = "public._license_entitlement_authorized(uuid,text,uuid,text,uuid,timestamp with time zone,uuid,text)";
    const acl = (await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(
      "SELECT has_function_privilege('anon',$1,'EXECUTE') AS anon,has_function_privilege('authenticated',$1,'EXECUTE') AS authenticated,has_function_privilege('service_role',$1,'EXECUTE') AS service", [signature],
    )).rows[0];
    expect(acl).toEqual({ anon:false, authenticated:false, service:false });
    const defs = (await db.query<{ body: string }>(
      "SELECT pg_get_functiondef($1::regprocedure) AS body UNION ALL SELECT pg_get_functiondef($2::regprocedure)",
      ["public.list_order_license_items(uuid,uuid,text)","public.reveal_product_license_code(uuid,uuid,text)"],
    )).rows;
    expect(defs).toHaveLength(2);
    for (const def of defs) expect(def.body).toContain("_license_entitlement_authorized");
  });

  it("keeps the list and shared authorization helper unavailable to client roles", async () => {
    const { order } = await grantGuestEntitlement();
    for (const role of ["anon","authenticated"] as const) {
      await expect(listLicenses(order, null, TOKEN, role)).rejects.toThrow(/permission denied/i);
    }
    const acl = (await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(
      "SELECT has_function_privilege('anon','public.list_order_license_items(uuid,uuid,text)','EXECUTE') AS anon, has_function_privilege('authenticated','public.list_order_license_items(uuid,uuid,text)','EXECUTE') AS authenticated, has_function_privilege('service_role','public.list_order_license_items(uuid,uuid,text)','EXECUTE') AS service",
    )).rows[0];
    expect(acl).toEqual({ anon:false, authenticated:false, service:true });
    expect(await decryptCount()).toBe(0);
  });
});

describe("R028-31 license code authorization", () => {
  it("decrypts real pgcrypto ciphertext for the signed-in entitlement owner", async () => {
    const { ent } = await seedEntitlement({ orderUser: OWNER, entUser: OWNER });
    expect(await reveal(ent, OWNER, null)).toMatchObject({ ok: true, status: "active", license_code: CODE });
    expect(await decryptCount()).toBe(1);
  });

  it("retains encrypted admin-add and buyer reveal round trip", async () => {
    const { ent } = await seedEntitlement({ orderUser: OWNER, entUser: OWNER });
    await db.exec("DELETE FROM public.product_license_codes");
    const added = await asRole<{ result: { added: number } }>("service_role", "SELECT public.admin_add_product_license_codes($1::uuid,$2::uuid,$3::text[]) AS result", [ACTOR, PRODUCT, [CODE]]);
    expect(added.rows[0].result.added).toBe(1);
    const stored = (await db.query<{ code_ciphertext: string }>("UPDATE public.product_license_codes SET status='assigned', entitlement_id=$1 WHERE product_id=$2 RETURNING code_ciphertext", [ent, PRODUCT])).rows[0];
    expect(stored.code_ciphertext).not.toContain(CODE);
    expect(await reveal(ent, OWNER, null)).toMatchObject({ ok: true, license_code: CODE });
    expect(await decryptCount()).toBe(1);
  });

  it("decrypts for an unclaimed guest order with a matching unexpired token", async () => {
    const { ent } = await seedEntitlement();
    expect(await reveal(ent, null, TOKEN)).toMatchObject({ ok: true, license_code: CODE });
    expect(await decryptCount()).toBe(1);
  });

  it("denies an authenticated nonowner", async () => {
    const { ent } = await seedEntitlement({ orderUser: OWNER, entUser: OWNER });
    await expectDenied(ent, OTHER, null);
  });

  it.each([
    ["signed-in caller with missing token", OTHER, null],
    ["signed-in caller with wrong token", OTHER, WRONG],
    ["anonymous caller with missing token", null, null],
    ["anonymous caller with wrong token", null, WRONG],
    ["blank token", OTHER, " "],
  ])("denies a guest entitlement to %s without decrypting", async (_label, caller, token) => {
    const { ent } = await seedEntitlement();
    await expectDenied(ent, caller, token);
  });

  it.each([
    ["expired", "2001-01-01T00:00:00Z"],
    ["null expiry", null],
  ])("denies a %s guest token", async (_label, expiry) => {
    const { ent } = await seedEntitlement({ expiry });
    await expectDenied(ent, OTHER, TOKEN);
  });

  it("allows the original unexpired guest token after the order is linked but its entitlement is not", async () => {
    const { order, ent, emailHash, entUser } = await grantGuestEntitlement();
    expect(emailHash).toMatch(/^[a-f0-9]{64}$/);
    expect(entUser).toBeNull();
    await db.query("UPDATE public.orders SET user_id=$1 WHERE id=$2", [OWNER, order]);
    expect(await reveal(ent, null, TOKEN)).toMatchObject({ ok: true, license_code: CODE });
    expect(await decryptCount()).toBe(1);
  });

  it("allows the original token after both order and entitlement link to the same account", async () => {
    const { order, ent, emailHash } = await grantGuestEntitlement();
    await db.query("UPDATE public.orders SET user_id=$1 WHERE id=$2", [OWNER, order]);
    await db.query("UPDATE public.product_entitlements SET user_id=$1 WHERE id=$2", [OWNER, ent]);
    expect(await reveal(ent, null, TOKEN)).toMatchObject({ ok: true, license_code: CODE });
    // Refulfilment must preserve the original guest marker and remain idempotent.
    const replay = await asRole<{ result: number }>("service_role", "SELECT public.grant_product_entitlements_for_order($1::uuid) AS result", [order]);
    expect(replay.rows[0].result).toBe(0);
    const row = (await db.query<{ email_hash: string | null }>("SELECT email_hash FROM public.product_entitlements WHERE id=$1", [ent])).rows[0];
    expect(row.email_hash).toBe(emailHash);
    expect(await reveal(ent, OTHER, TOKEN)).toMatchObject({ ok: true, license_code: CODE });
    expect(await decryptCount()).toBe(2);
  });

  it("keeps the linked account owner authorized after the original guest token expires", async () => {
    const { order, ent } = await grantGuestEntitlement();
    await db.query("UPDATE public.orders SET user_id=$1,guest_expires_at='2001-01-01T00:00:00Z' WHERE id=$2", [OWNER, order]);
    await db.query("UPDATE public.product_entitlements SET user_id=$1 WHERE id=$2", [OWNER, ent]);

    await expectDenied(ent, null, TOKEN);
    expect(await reveal(ent, OWNER, null)).toMatchObject({ ok: true, status: "active", license_code: CODE });
    expect(await decryptCount()).toBe(1);
  });

  it("denies a valid guest token when the entitlement belongs to another user", async () => {
    const { ent } = await seedEntitlement({ guestOrigin: true, orderUser: OWNER, entUser: OTHER });
    await expectDenied(ent, null, TOKEN);
  });

  it("denies a guest token for an owned entitlement on an unlinked order", async () => {
    const { ent } = await seedEntitlement({ guestOrigin: true, orderUser: null, entUser: OWNER });
    await expectDenied(ent, null, TOKEN);
  });

  it("denies a member-origin order even if its order row carries guest-like fields and a token", async () => {
    const { order, ent } = await seedEntitlement({ orderUser: OWNER, entUser: OWNER });
    await db.query("UPDATE public.orders SET guest_email=$1 WHERE id=$2", [GUEST_EMAIL, order]);
    await expectDenied(ent, null, TOKEN);
  });

  it.each(["missing", "mismatched"])("denies a linked order with %s guest-origin evidence", async (kind) => {
    const { ent } = await seedEntitlement({ guestOrigin: true, orderUser: OWNER, entUser: OWNER });
    await db.query("UPDATE public.product_entitlements SET email_hash=$1 WHERE id=$2", [kind === "missing" ? null : "not-the-email-hash", ent]);
    await expectDenied(ent, null, TOKEN);
  });

  it("fails closed for an entitlement first granted after linkage while preserving its owner access", async () => {
    const { ent, emailHash, entUser } = await grantGuestEntitlement(true);
    expect(emailHash).toBeNull();
    expect(entUser).toBe(OWNER);
    await expectDenied(ent, null, TOKEN);
    expect(await reveal(ent, OWNER, null)).toMatchObject({ ok: true, license_code: CODE });
    expect(await decryptCount()).toBe(1);
  });

  it("never decrypts a revoked linked guest entitlement even with its original token", async () => {
    const { ent } = await seedEntitlement({ guestOrigin: true, orderUser: OWNER, entUser: OWNER, status: "revoked" });
    await expectDenied(ent, null, TOKEN, "entitlement_revoked");
  });

  it("does not decrypt revoked or awaiting entitlements", async () => {
    const revoked = await seedEntitlement({ orderUser: OWNER, entUser: OWNER, status: "revoked" });
    await expectDenied(revoked.ent, OWNER, null, "entitlement_revoked");
    const awaiting = await seedEntitlement({ orderUser: OWNER, entUser: OWNER, status: "awaiting_code" });
    expect(await reveal(awaiting.ent, OWNER, null)).toMatchObject({ ok: true, status: "awaiting_code", license_code: null });
    expect(await decryptCount()).toBe(0);
    await expectDenied(awaiting.ent, OTHER, null);
  });

  it("allows only service_role to execute the reveal RPC", async () => {
    const { ent } = await seedEntitlement({ orderUser: OWNER, entUser: OWNER });
    await expect(reveal(ent, OWNER, null, "authenticated")).rejects.toThrow(/permission denied/i);
    await expect(reveal(ent, OWNER, null, "anon")).rejects.toThrow(/permission denied/i);
    const acl = (await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(
      "SELECT has_function_privilege('anon','public.reveal_product_license_code(uuid,uuid,text)','EXECUTE') AS anon, has_function_privilege('authenticated','public.reveal_product_license_code(uuid,uuid,text)','EXECUTE') AS authenticated, has_function_privilege('service_role','public.reveal_product_license_code(uuid,uuid,text)','EXECUTE') AS service",
    )).rows[0];
    expect(acl).toEqual({ anon: false, authenticated: false, service: true });
    expect(await decryptCount()).toBe(0);
  });
});

// The complete paid transition uses the original trigger and pending M5 grant.
async function makeUnitOrder(quantity: number, codes: string[]) {
  const order = await seedOrder({ guestEmail: GUEST_EMAIL, status: "pending" });
  const variant = id(next++), item = id(next++);
  await db.query("UPDATE public.products SET metadata=$1::jsonb WHERE id=$2", [JSON.stringify({ digital_type: "license_code" }), PRODUCT]);
  await db.query("INSERT INTO public.product_variants(id,product_id) VALUES ($1,$2)", [variant, PRODUCT]);
  await db.query("INSERT INTO public.order_items(id,order_id,variant_id,quantity) VALUES ($1,$2,$3,$4)", [item, order, variant, quantity]);
  if (codes.length) await asRole("service_role", "SELECT public.admin_add_product_license_codes($1::uuid,$2::uuid,$3::text[])", [ACTOR, PRODUCT, codes]);
  return { order, item };
}

async function paidEntitlement(order: string) {
  await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [order]);
  const row = (await db.query<{ id: string; status: string }>("SELECT id,status FROM public.product_entitlements WHERE order_id=$1", [order])).rows[0];
  return row.id;
}

async function assigned(ent: string) {
  return (await db.query<{ id: string; status: string }>(
    "SELECT id,status FROM public.product_license_codes WHERE entitlement_id=$1 AND status='assigned' ORDER BY id", [ent],
  )).rows;
}

async function entitlementStatus(ent: string) {
  return (await db.query<{ status: string; revoked_reason: string | null }>(
    "SELECT status,revoked_reason FROM public.product_entitlements WHERE id=$1", [ent],
  )).rows[0];
}

async function replenish(codes: string[]) {
  return asRole("service_role", "SELECT public.admin_add_product_license_codes($1::uuid,$2::uuid,$3::text[])", [ACTOR, PRODUCT, codes]);
}

async function regrant(order: string) {
  return asRole<{ result: number }>("service_role", "SELECT public.grant_product_entitlements_for_order($1::uuid) AS result", [order]);
}

describe("R028-34 one license code per paid unit", () => {
  it("retains the single-code scalar while returning a one-element code list", async () => {
    const { order } = await makeUnitOrder(1, ["UNIT-A"]);
    const ent = await paidEntitlement(order);
    expect(await assigned(ent)).toHaveLength(1);
    expect(await reveal(ent, null, TOKEN)).toMatchObject({
      ok: true, status: "active", license_code: "UNIT-A", license_codes: ["UNIT-A"], required_count: 1, allocated_count: 1,
    });
    expect(await decryptCount()).toBe(1);
  });

  it("assigns and reveals exactly one distinct code for each paid unit", async () => {
    const { order } = await makeUnitOrder(3, ["UNIT-A", "UNIT-B", "UNIT-C", "SPARE"]);
    const ent = await paidEntitlement(order);
    const rows = await assigned(ent);
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row) => row.id)).size).toBe(3);
    await expectDenied(ent, OTHER, WRONG);
    const result = await reveal(ent, null, TOKEN);
    expect(result).toMatchObject({ ok: true, status: "active", required_count: 3, allocated_count: 3 });
    expect(result.license_codes).toHaveLength(3);
    expect(new Set(result.license_codes).size).toBe(3);
    expect(result.license_codes?.every((code) => ["UNIT-A", "UNIT-B", "UNIT-C", "SPARE"].includes(code))).toBe(true);
    expect(result.license_code).toBe(result.license_codes?.[0]);
    expect(await decryptCount()).toBe(3);
  });

  it("keeps partial stock awaiting without decrypting, then fills only the deficit on explicit replay", async () => {
    const { order } = await makeUnitOrder(3, ["UNIT-A", "UNIT-B"]);
    const ent = await paidEntitlement(order);
    expect(await assigned(ent)).toHaveLength(2);
    expect((await entitlementStatus(ent)).status).toBe("awaiting_code");
    expect(await reveal(ent, null, TOKEN)).toMatchObject({
      ok: true, status: "awaiting_code", license_code: null, license_codes: [], required_count: 3, allocated_count: 2,
    });
    expect(await decryptCount()).toBe(0);
    await replenish(["UNIT-C"]);
    expect((await entitlementStatus(ent)).status).toBe("awaiting_code");
    expect((await regrant(order)).rows[0].result).toBe(0);
    expect(await assigned(ent)).toHaveLength(3);
    expect((await entitlementStatus(ent)).status).toBe("active");
    expect((await regrant(order)).rows[0].result).toBe(0);
    expect(await assigned(ent)).toHaveLength(3);
    const result = await reveal(ent, null, TOKEN);
    expect(result).toMatchObject({ ok: true, status: "active", required_count: 3, allocated_count: 3 });
    expect(new Set(result.license_codes)).toEqual(new Set(["UNIT-A", "UNIT-B", "UNIT-C"]));
  });

  it("records zero stock truthfully and remains awaiting until every unit can be filled", async () => {
    const { order } = await makeUnitOrder(3, []);
    const ent = await paidEntitlement(order);
    expect((await entitlementStatus(ent)).status).toBe("awaiting_code");
    expect(await reveal(ent, null, TOKEN)).toMatchObject({ status: "awaiting_code", allocated_count: 0, required_count: 3 });
    await replenish(["UNIT-A"]);
    await regrant(order);
    expect(await assigned(ent)).toHaveLength(1);
    expect(await reveal(ent, null, TOKEN)).toMatchObject({ status: "awaiting_code", allocated_count: 1, required_count: 3 });
    expect(await decryptCount()).toBe(0);
    await replenish(["UNIT-B", "UNIT-C"]);
    await regrant(order);
    expect((await entitlementStatus(ent)).status).toBe("active");
    expect(await assigned(ent)).toHaveLength(3);
  });

  it.each(["packed", "shipped", "delivered"])(
    "fills awaiting code stock when an order has advanced to %s",
    async (status) => {
      const { order } = await makeUnitOrder(1, []);
      const ent = await paidEntitlement(order);
      await db.query("UPDATE public.orders SET status=$1::public.order_status WHERE id=$2", [status, order]);
      await replenish([`LATE-${status}`]);

      expect((await regrant(order)).rows[0].result).toBe(0);
      expect((await entitlementStatus(ent)).status).toBe("active");
      expect(await assigned(ent)).toHaveLength(1);
      expect(await reveal(ent, null, TOKEN)).toMatchObject({
        ok: true,
        status: "active",
        license_codes: [`LATE-${status}`],
      });
    },
  );

  it.each(["cancelled", "refunded"])(
    "does not allocate reserved stock when an order is %s",
    async (status) => {
      const { order } = await makeUnitOrder(1, []);
      const ent = await paidEntitlement(order);
      await db.query("UPDATE public.orders SET status=$1::public.order_status WHERE id=$2", [status, order]);
      await replenish([`LATE-${status}`]);

      expect((await regrant(order)).rows[0].result).toBe(0);
      expect(await assigned(ent)).toHaveLength(0);
      expect((await entitlementStatus(ent)).status).toBe(status === "refunded" ? "revoked" : "awaiting_code");
    },
  );

  it.each([
    ["active", 1, ["UNIT-A"]],
    ["awaiting_code", 3, ["UNIT-A"]],
  ])("revokes %s rights on refund and only releases undisclosed reservations", async (label, quantity, codes) => {
    const { order } = await makeUnitOrder(quantity, codes);
    const ent = await paidEntitlement(order);
    expect((await entitlementStatus(ent)).status).toBe(label);

    if (label === "active") {
      expect(await reveal(ent, null, TOKEN)).toMatchObject({
        ok: true,
        status: "active",
        license_codes: codes,
      });
      expect(await decryptCount()).toBe(codes.length);
    } else {
      expect(await reveal(ent, null, TOKEN)).toMatchObject({
        ok: true,
        status: "awaiting_code",
        license_code: null,
        license_codes: [],
        allocated_count: codes.length,
      });
      expect(await decryptCount()).toBe(0);
    }

    await db.query("UPDATE public.orders SET status='refunded' WHERE id=$1", [order]);
    expect(await entitlementStatus(ent)).toMatchObject({ status: "revoked", revoked_reason: "refunded" });
    await expectDenied(ent, null, TOKEN, "entitlement_revoked");
    expect((await regrant(order)).rows[0].result).toBe(0);
    expect(await assigned(ent)).toHaveLength(label === "active" ? codes.length : 0);
  });

  it("makes partial awaiting-code reservations available to a later paid order after refund", async () => {
    const first = await makeUnitOrder(2, ["NEVER-REVEALED"]);
    const firstEnt = await paidEntitlement(first.order);
    expect(await reveal(firstEnt, null, TOKEN)).toMatchObject({
      ok: true,
      status: "awaiting_code",
      license_codes: [],
      allocated_count: 1,
    });
    expect(await decryptCount()).toBe(0);

    await db.query("UPDATE public.orders SET status='refunded' WHERE id=$1", [first.order]);
    expect(await assigned(firstEnt)).toHaveLength(0);
    expect((await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.product_license_codes WHERE product_id=$1 AND status='available'",
      [PRODUCT],
    )).rows[0].count).toBe(1);

    const second = await makeUnitOrder(1, []);
    const secondEnt = await paidEntitlement(second.order);
    expect(await assigned(secondEnt)).toHaveLength(1);
    expect(await reveal(secondEnt, null, TOKEN)).toMatchObject({
      ok: true,
      status: "active",
      license_codes: ["NEVER-REVEALED"],
    });
  });

  it("fails closed without the order item needed to verify purchased quantity", async () => {
    const { order, item } = await makeUnitOrder(1, ["UNIT-A"]);
    const ent = await paidEntitlement(order);
    await db.query("DELETE FROM public.order_items WHERE id=$1", [item]);
    await expectDenied(ent, null, TOKEN, "license_quantity_unavailable");
  });

  it("does not allocate or reveal codes for an unrecognized digital type", async () => {
    const { order } = await makeUnitOrder(1, ["UNIT-A"]);
    await db.query("UPDATE public.products SET metadata=$1::jsonb WHERE id=$2", [JSON.stringify({ digital_type: "license" }), PRODUCT]);
    const ent = await paidEntitlement(order);

    expect(await assigned(ent)).toHaveLength(0);
    expect((await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM public.product_license_codes WHERE status='available' AND product_id=$1",
      [PRODUCT],
    )).rows[0].count).toBe(1);
    expect(await listLicenses(order, null, TOKEN)).toEqual({ ok: true, items: [] });
    await expectDenied(ent, null, TOKEN, "license_type_unavailable");
    expect(await decryptCount()).toBe(0);
  });

  it("rejects non-READ-COMMITTED allocation so retries cannot use an old snapshot", async () => {
    const { order } = await makeUnitOrder(2, ["UNIT-A", "UNIT-B"]);
    await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ");
    try {
      await expect(db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [order]))
        .rejects.toThrow(/LICENSE_ALLOCATION_READ_COMMITTED_REQUIRED/);
    } finally { await db.exec("ROLLBACK"); }
    const rows = await db.query("SELECT id FROM public.product_entitlements WHERE order_id=$1", [order]);
    expect(rows.rows).toHaveLength(0);
  });

  it("does not restrict non-license digital grants at higher isolation", async () => {
    const { order } = await makeUnitOrder(1, []);
    await db.query("UPDATE public.products SET metadata=$1::jsonb WHERE id=$2", [JSON.stringify({ digital_type: "pdf" }), PRODUCT]);
    await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ");
    try {
      await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [order]);
      await db.exec("COMMIT");
    } catch (error) { await db.exec("ROLLBACK"); throw error; }
    const rows = await db.query<{ status: string }>("SELECT status FROM public.product_entitlements WHERE order_id=$1", [order]);
    expect(rows.rows[0].status).toBe("active");
  });

  it("does not allocate codes or revive an explicitly revoked entitlement on replay", async () => {
    const { order } = await makeUnitOrder(1, []);
    const ent = await paidEntitlement(order);
    await db.query("UPDATE public.product_entitlements SET status='revoked' WHERE id=$1", [ent]);
    await replenish(["UNIT-A"]);
    await regrant(order);
    expect((await entitlementStatus(ent)).status).toBe("revoked");
    expect(await assigned(ent)).toHaveLength(0);
    await expectDenied(ent, null, TOKEN, "entitlement_revoked");
  });

  it("rolls back the paid transition and every reserved code on an injected lock failure", async () => {
    const { order } = await makeUnitOrder(2, ["UNIT-A", "UNIT-B"]);
    await db.exec("CREATE TABLE public.test_license_update_calls(id integer); CREATE FUNCTION public.test_license_lock_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS (SELECT 1 FROM public.test_license_update_calls) THEN RAISE EXCEPTION 'simulated_lock_failure' USING ERRCODE='55P03'; END IF; INSERT INTO public.test_license_update_calls VALUES (1); RETURN NEW; END $$; CREATE TRIGGER test_license_lock_fault BEFORE UPDATE ON public.product_license_codes FOR EACH ROW EXECUTE FUNCTION public.test_license_lock_fault();");
    try {
      await expect(db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [order])).rejects.toMatchObject({ code: "55P03" });
    } finally { await db.exec("DROP TRIGGER test_license_lock_fault ON public.product_license_codes; DROP FUNCTION public.test_license_lock_fault(); DROP TABLE public.test_license_update_calls;"); }
    const state = (await db.query<{ status: string }>("SELECT status FROM public.orders WHERE id=$1", [order])).rows[0];
    expect(state.status).toBe("pending");
    expect((await db.query("SELECT id FROM public.product_entitlements WHERE order_id=$1", [order])).rows).toHaveLength(0);
    expect((await db.query("SELECT id FROM public.product_license_codes WHERE status='available'")).rows).toHaveLength(2);
  });
});

describe("R028-30 production lock actor and atomicity", () => {
  it("locks and unlocks a paid order with the genuine actor and matching audits", async () => {
    const order = await seedOrder();
    await lock(ACTOR, order, true);
    let state = await orderAndAudits(order);
    expect(state.row.production_locked_at).not.toBeNull();
    expect(state.row.production_locked_by).toBe(ACTOR);
    expect(state.audit).toMatchObject([{ actor_id: ACTOR, action: "order.production_lock", resource_id: order, metadata: { locked: true } }]);
    await lock(ACTOR, order, false);
    state = await orderAndAudits(order);
    expect(state.row.production_locked_at).toBeNull();
    expect(state.row.production_locked_by).toBeNull();
    expect(state.audit).toMatchObject([{ actor_id: ACTOR }, { actor_id: ACTOR, action: "order.production_unlock", resource_id: order, metadata: { locked: false } }]);
  });

  it("rejects unpaid orders and stale lock transitions without audit", async () => {
    const unpaid = await seedOrder({ status: "pending" });
    await expect(lock(ACTOR, unpaid, true)).rejects.toThrow(/order_lock_conflict/);
    expect((await orderAndAudits(unpaid)).audit).toHaveLength(0);
    const stale = await seedOrder({ locked: true });
    await expect(lock(ACTOR, stale, true)).rejects.toThrow(/order_lock_conflict/);
    expect((await orderAndAudits(stale)).audit).toHaveLength(0);
  });

  it.each([["NULL", null], ["zero UUID", ZERO]])("rejects %s explicit actor before changing or auditing", async (_label, actor) => {
    const order = await seedOrder();
    await expect(lock(actor, order, true)).rejects.toThrow(/ACTOR_REQUIRED/);
    const state = await orderAndAudits(order);
    expect(state.row.production_locked_at).toBeNull();
    expect(state.row.production_locked_by).toBeNull();
    expect(state.audit).toHaveLength(0);
  });

  it("rejects a null explicit actor even when auth.uid exists", async () => {
    const order = await seedOrder();
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [ACTOR]);
    await expect(lock(null, order, true)).rejects.toThrow(/ACTOR_REQUIRED/);
    expect((await orderAndAudits(order)).audit).toHaveLength(0);
  });

  it("rejects NULL locked rather than unlocking the paid order", async () => {
    const order = await seedOrder({ locked: true });
    await expect(lock(ACTOR, order, null)).rejects.toThrow(/LOCKED_REQUIRED/);
    const state = await orderAndAudits(order);
    expect(state.row.production_locked_at).not.toBeNull();
    expect(state.row.production_locked_by).toBe(ACTOR);
    expect(state.audit).toHaveLength(0);
  });

  it("rejects actorless overload with no real auth.uid", async () => {
    const order = await seedOrder();
    await expect(actorlessLock(order, true)).rejects.toThrow(/ACTOR_REQUIRED/);
    const state = await orderAndAudits(order);
    expect(state.row.production_locked_at).toBeNull();
    expect(state.audit).toHaveLength(0);
  });

  it("actorless overload uses genuine auth.uid when present", async () => {
    const order = await seedOrder();
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [ACTOR]);
    await actorlessLock(order, true);
    const state = await orderAndAudits(order);
    expect(state.row.production_locked_by).toBe(ACTOR);
    expect(state.audit).toMatchObject([{ actor_id: ACTOR, action: "order.production_lock" }]);
  });

  it("rolls back the order update when audit insertion fails", async () => {
    const order = await seedOrder();
    await db.exec("CREATE FUNCTION public.test_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_audit_failure'; END $$; CREATE TRIGGER test_fail_audit BEFORE INSERT ON public.admin_audit_log FOR EACH ROW EXECUTE FUNCTION public.test_fail_audit();");
    try { await expect(lock(ACTOR, order, true)).rejects.toThrow(/injected_audit_failure/); }
    finally { await db.exec("DROP TRIGGER test_fail_audit ON public.admin_audit_log; DROP FUNCTION public.test_fail_audit();"); }
    const state = await orderAndAudits(order);
    expect(state.row.production_locked_at).toBeNull();
    expect(state.row.production_locked_by).toBeNull();
    expect(state.audit).toHaveLength(0);
  });

  it("denies both overloads to client roles and grants service only", async () => {
    const order = await seedOrder();
    await expect(lock(ACTOR, order, true, "authenticated")).rejects.toThrow(/permission denied/i);
    await expect(lock(ACTOR, order, true, "anon")).rejects.toThrow(/permission denied/i);
    const signatures = ["public.admin_set_order_production_lock(uuid,uuid,boolean,text)", "public.admin_set_order_production_lock(uuid,boolean,text)"];
    for (const signature of signatures) {
      const { rows } = await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(
        "SELECT has_function_privilege('anon',$1,'EXECUTE') AS anon, has_function_privilege('authenticated',$1,'EXECUTE') AS authenticated, has_function_privilege('service_role',$1,'EXECUTE') AS service", [signature],
      );
      expect(rows[0]).toEqual({ anon: false, authenticated: false, service: true });
    }
    expect((await orderAndAudits(order)).audit).toHaveLength(0);
  });
});
