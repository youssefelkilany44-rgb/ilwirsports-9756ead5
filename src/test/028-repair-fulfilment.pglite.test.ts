/**
 * Disposable Postgres regression. Original binding migration and the exact
 * Flex registration trigger are applied before the forward repair. The schema
 * below models referenced columns and real enum values, not the whole app.
 * PGlite uses one connection: duplicate calls are tested, inter-connection races
 * and deployed database behaviour are not proven here.
 */
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { calculateCommerceQuote, hashCommerceQuote, type HashedCommerceQuote } from "@/lib/commerce-quote";

const read = (file: string) => readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8");
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PAYER = uid(1), OTHER = uid(2), LEAGUE = uid(3), SEASON = uid(4), DIVISION = uid(5), TOURNAMENT = uid(6);
let db: PGlite;
let quote: HashedCommerceQuote;
let nextId = 100;
let legacy: { order: string; claim: any; retry: any; insertError: string };

async function asRole<T extends Record<string, unknown> = Record<string, unknown>>(role: string, sql: string) {
  await db.exec(`SELECT set_config('request.jwt.claim.role', '${role}', false); SET ROLE ${role}`);
  try { return await db.query<T>(sql); } finally { await db.exec("RESET ROLE"); }
}

async function seedFlex(opts: { orderUser?: string; bindingUser?: string; orderAmount?: number; bindingAmount?: number;
  paymentUser?: string; paymentAmount?: number; orderCurrency?: string; bindingCurrency?: string;
  paymentCurrency?: string; status?: string; paymentStatus?: string } = {}) {
  const order = uid(nextId++);
  const payer = opts.orderUser ?? PAYER;
  await db.exec(`SELECT set_config('request.jwt.claim.role', 'service_role', false)`);
  await db.query(`INSERT INTO orders (id,user_id,status,total_cents,currency) VALUES ($1,$2,$3,$4,$5)`,
    [order, payer, opts.status ?? "paid", opts.orderAmount ?? 3000, opts.orderCurrency ?? "MYR"]);
  await db.query(`INSERT INTO payments (id,order_id,user_id,provider,status,amount_cents,currency,provider_ref)
    VALUES ($1,$2,$3,'hitpay',$4,$5,$6,$7)`,
    [uid(nextId++), order, opts.paymentUser ?? payer, opts.paymentStatus ?? "succeeded", opts.paymentAmount ?? 3000, opts.paymentCurrency ?? "MYR", `test:${order}`]);
  await db.query(`INSERT INTO order_entitlements (order_id,kind,target_id,competition_season_id,competition_league_id,division_code,user_id,amount_cents,currency)
    VALUES ($1,'flex_entry',$2,$2,$6,'C',$3,$4,$5)`,
    [order, SEASON, opts.bindingUser ?? payer, opts.bindingAmount ?? 3000, opts.bindingCurrency ?? "MYR", LEAGUE]);
  return order;
}

async function call(order: string) {
  const { rows } = await asRole<{ result: { fulfilled: boolean; skipped: boolean } }>("service_role",
    `SELECT public.fulfil_paid_competition_order('${order}'::uuid, NULL::uuid) AS result`);
  return rows[0].result;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; ALTER ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon,authenticated,service_role;
    CREATE TYPE order_status AS ENUM ('pending','paid','shipped','delivered','cancelled','refunded','packed','pending_review','failed','abandoned','refund_requested');
    CREATE TYPE payment_status AS ENUM ('pending','succeeded','failed','refunded','pending_review');
    CREATE TYPE payment_provider AS ENUM ('stripe','hitpay','manual','duitnow');
    CREATE TYPE league_team_status AS ENUM ('pending_payment','confirmed','withdrawn');
    CREATE TYPE tournament_registration_status AS ENUM ('pending_payment','confirmed','withdrawn','refunded','waitlist');
    CREATE TABLE orders (id uuid PRIMARY KEY, user_id uuid, status order_status NOT NULL, total_cents integer NOT NULL, currency text NOT NULL, commerce_quote jsonb,
      guest_token uuid, guest_expires_at timestamptz, reservation_released boolean NOT NULL DEFAULT false,
      reservation_expires_at timestamptz, updated_at timestamptz DEFAULT now());
    CREATE TABLE payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid REFERENCES orders(id), user_id uuid,
      status payment_status NOT NULL, provider payment_provider NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL,
      provider_ref text, created_at timestamptz DEFAULT now());
    CREATE TABLE participant_payments (id uuid PRIMARY KEY);
    CREATE TABLE payment_audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid NOT NULL REFERENCES participant_payments(id),
      actor_id uuid NOT NULL, action text, previous_status text, new_status text, reason text);
    CREATE TABLE store_audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid, action text NOT NULL,
      entity text NOT NULL, entity_id uuid, "before" jsonb, "after" jsonb, created_at timestamptz DEFAULT now(), idempotency_key text);
    CREATE TABLE store_payment_attempts (order_id uuid NOT NULL REFERENCES orders(id));
    CREATE TABLE leagues (id uuid PRIMARY KEY, status text NOT NULL, is_hidden boolean NOT NULL DEFAULT false);
    CREATE TABLE league_seasons (id uuid PRIMARY KEY, league_id uuid REFERENCES leagues(id), status text NOT NULL,
      is_hidden boolean NOT NULL DEFAULT false, registration_open boolean NOT NULL DEFAULT true, entry_fee_cents integer NOT NULL);
    CREATE TABLE league_divisions (id uuid PRIMARY KEY, league_id uuid REFERENCES leagues(id), code text NOT NULL, sort integer DEFAULT 0);
    CREATE TABLE flex_players (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), season_id uuid REFERENCES league_seasons(id),
      user_id uuid NOT NULL, division_id uuid REFERENCES league_divisions(id), rating numeric DEFAULT 1500,
      rating_deviation numeric DEFAULT 350, status text DEFAULT 'active', UNIQUE(season_id,user_id));
    CREATE TABLE league_teams (id uuid PRIMARY KEY, season_id uuid REFERENCES league_seasons(id), captain_user_id uuid,
      amount_cents integer, currency text, status league_team_status, approved_by uuid, approved_at timestamptz);
    CREATE TABLE tournaments (id uuid PRIMARY KEY, max_teams integer, teams_joined integer NOT NULL DEFAULT 0);
    CREATE TABLE tournament_registrations (id uuid PRIMARY KEY, tournament_id uuid NOT NULL REFERENCES tournaments(id),
      user_id uuid, status tournament_registration_status, amount_cents integer, cancelled_at timestamptz, approved_by uuid, approved_at timestamptz);
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT INSERT ON flex_players TO authenticated;
    INSERT INTO leagues VALUES ('${LEAGUE}','open',false);
    INSERT INTO league_seasons VALUES ('${SEASON}','${LEAGUE}','open',false,true,3000);
  `);
  await db.exec(read("20260923090000_order_entitlements_fulfilment_binding.sql"));
  await db.exec(`ALTER TABLE public.order_entitlements ADD COLUMN competition_season_id uuid, ADD COLUMN competition_league_id uuid`);
  const lifecycle = read("20261026090100_league_lifecycle_guarded_delete.sql");
  const start = lifecycle.indexOf("CREATE OR REPLACE FUNCTION public.guard_flex_player_registration_open()");
  const endMarker = "FOR EACH ROW EXECUTE FUNCTION public.guard_flex_player_registration_open();";
  const end = lifecycle.indexOf(endMarker, start);
  if (start < 0 || end < 0) throw new Error("Original Flex registration trigger not found");
  await db.exec(lifecycle.slice(start, end + endMarker.length));
  // Install the actual capacity rewrite and tournament-count triggers.
  const tournament = read("20260617195518_d0254603-dd7b-4d4c-8ff5-3c3724f1e8dd.sql");
  const tournamentStart = tournament.indexOf("CREATE OR REPLACE FUNCTION public.tournament_registration_capacity()");
  const tournamentEndMarker = "FOR EACH ROW EXECUTE FUNCTION public.tournament_registration_count_sync();";
  const tournamentEnd = tournament.indexOf(tournamentEndMarker, tournamentStart);
  if (tournamentStart < 0 || tournamentEnd < 0) throw new Error("Tournament capacity triggers not found");
  await db.exec(tournament.slice(tournamentStart, tournamentEnd + tournamentEndMarker.length));
  await db.query("INSERT INTO tournaments(id,max_teams) VALUES ($1,10)", [TOURNAMENT]);

  // Reproduce the pre-repair bug with actual SQL: a committed claim followed by
  // a failed target write leaves a retry falsely classified as already done.
  const order = await seedFlex();
  const claim = (await asRole<{ result: unknown }>("service_role", `SELECT fulfil_order_entitlement('${order}') AS result`)).rows[0].result;
  let insertError = "";
  try {
    await asRole("service_role", `INSERT INTO flex_players(season_id,user_id,division_id) VALUES ('${SEASON}','${PAYER}','${DIVISION}')`);
  } catch (error) { insertError = String(error); }
  const retry = (await asRole<{ result: unknown }>("service_role", `SELECT fulfil_order_entitlement('${order}') AS result`)).rows[0].result;
  legacy = { order, claim, retry, insertError };
  await db.exec(`INSERT INTO league_divisions VALUES ('${DIVISION}','${LEAGUE}','C',1)`);
  quote = await hashCommerceQuote(calculateCommerceQuote({
    lines: [{ variant_id: uid(20), product_id: uid(21), product_kind: "power_up", quantity: 1,
      unit_price_cents: 3000, currency: "MYR", preorder: false }],
    membership: { tier: "free", welcome_eligible: false }, product_rules: [], shipping: null, tax_cents: 0,
  }));
  expect(quote.grand_total_cents).toBe(3000);
  // A new enum value must commit before any statement uses it.
  await db.exec(read("20261101095500_payment_provider_whatsapp.sql"));
  await db.exec(read("20261101100000_atomic_competition_fulfilment.sql"));
  await db.exec(read("20261101101000_whatsapp_order_claim.sql"));
}, 30000);
afterAll(async () => { await db?.close(); });

describe("atomic competition fulfilment on real SQL", () => {
  it("reproduces the old lost activation, then repairs an already-fulfilled binding whose player is missing", async () => {
    expect(legacy.claim).toMatchObject({ ok: true });
    expect(legacy.insertError).toMatch(/foreign key/i);
    expect(legacy.retry).toMatchObject({ ok: false, reason: "already_fulfilled" });
    expect(await call(legacy.order)).toMatchObject({ fulfilled: true, skipped: false });
    const players = await db.query(`SELECT id FROM flex_players WHERE season_id='${SEASON}' AND user_id='${PAYER}'`);
    expect(players.rows).toHaveLength(1);
  });

  it("rolls back a failed activation and succeeds on retry; a duplicate does not insert a second player", async () => {
    const payer = uid(nextId++);
    const order = await seedFlex({ orderUser: payer });
    await db.exec(`CREATE OR REPLACE FUNCTION test_fail_flex_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_target_failure'; END $$;
      CREATE TRIGGER test_fail_flex BEFORE INSERT ON flex_players FOR EACH ROW EXECUTE FUNCTION test_fail_flex_insert()`);
    try { await expect(call(order)).rejects.toThrow(/injected_target_failure/); }
    finally { await db.exec(`DROP TRIGGER test_fail_flex ON flex_players; DROP FUNCTION test_fail_flex_insert()`); }
    const before = await db.query<{ state: string }>(`SELECT state FROM order_entitlements WHERE order_id='${order}'`);
    expect(before.rows[0].state).toBe("pending");
    expect((await db.query(`SELECT id FROM flex_players WHERE user_id='${payer}'`)).rows).toHaveLength(0);
    expect(await call(order)).toMatchObject({ fulfilled: true, skipped: false });
    expect(await call(order)).toMatchObject({ fulfilled: false, skipped: true });
    expect((await db.query(`SELECT id FROM flex_players WHERE user_id='${payer}'`)).rows).toHaveLength(1);
  });

  it("rolls the target and binding back if the commerce audit insert fails", async () => {
    const payer = uid(nextId++), order = await seedFlex({ orderUser: payer });
    await db.exec(`CREATE FUNCTION test_fail_store_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_audit_failure'; END $$;
      CREATE TRIGGER test_fail_store_audit BEFORE INSERT ON store_audit_log FOR EACH ROW EXECUTE FUNCTION test_fail_store_audit()`);
    try { await expect(call(order)).rejects.toThrow(/injected_audit_failure/); }
    finally { await db.exec(`DROP TRIGGER test_fail_store_audit ON store_audit_log; DROP FUNCTION test_fail_store_audit()`); }
    expect((await db.query<{ state: string }>(`SELECT state FROM order_entitlements WHERE order_id='${order}'`)).rows[0].state).toBe("pending");
    expect((await db.query(`SELECT id FROM flex_players WHERE user_id='${payer}'`)).rows).toHaveLength(0);
    expect(await call(order)).toMatchObject({ fulfilled: true, skipped: false });
  });

  it.each([
    ["unpaid order", { status: "pending" }],
    ["unsucceeded payment", { paymentStatus: "pending_review" }],
    ["binding payer mismatch", { bindingUser: OTHER }],
    ["binding amount mismatch", { bindingAmount: 2900 }],
    ["binding currency mismatch", { bindingCurrency: "USD" }],
    ["payment payer mismatch", { paymentUser: OTHER }],
    ["payment amount mismatch", { paymentAmount: 2900 }],
    ["payment currency mismatch", { paymentCurrency: "USD" }],
  ])("rejects %s without claiming or activating", async (_case, change) => {
    const payer = uid(nextId++);
    const order = await seedFlex({ orderUser: payer, ...change });
    let result: { fulfilled: boolean } | null = null;
    try { result = await call(order); } catch { /* rejection is a refusal */ }
    expect(result?.fulfilled).not.toBe(true);
    expect((await db.query<{ state: string }>(`SELECT state FROM order_entitlements WHERE order_id='${order}'`)).rows[0].state).toBe("pending");
    expect((await db.query(`SELECT id FROM flex_players WHERE user_id='${payer}'`)).rows).toHaveLength(0);
  });

  it("denies the RPC to anonymous and authenticated client roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      await expect(asRole(role, `SELECT public.fulfil_paid_competition_order('${legacy.order}'::uuid, NULL::uuid)`)).rejects.toThrow(/permission denied/i);
    }
  });

  it.each([
    ["payment amount differs", { paymentAmount: 1 }],
    ["payment payer differs", { paymentUser: OTHER }],
    ["payment currency differs", { paymentCurrency: "USD" }],
    ["payment is not succeeded", { paymentStatus: "pending_review" }],
    ["order is not paid", { status: "pending" }],
    ["binding payer differs", { bindingUser: OTHER }],
  ])("rejects a direct paid Flex insertion when %s", async (_case, change) => {
    const payer = uid(nextId++);
    await seedFlex({ orderUser: payer, ...change });
    await expect(asRole("service_role", `INSERT INTO flex_players(season_id,user_id,division_id) VALUES ('${SEASON}','${payer}','${DIVISION}')`))
      .rejects.toThrow(/FLEX_ENTRY_PAYMENT_REQUIRED/);
    expect((await db.query(`SELECT id FROM flex_players WHERE user_id='${payer}'`)).rows).toHaveLength(0);
  });

  it("permits a pending binding with matching paid evidence only through service authority", async () => {
    const payer = uid(nextId++), order = await seedFlex({ orderUser: payer });
    await expect(asRole("authenticated", `INSERT INTO flex_players(season_id,user_id,division_id) VALUES ('${SEASON}','${payer}','${DIVISION}')`)).rejects.toThrow(/FLEX_ENTRY_PAYMENT_REQUIRED/);
    await asRole("service_role", `INSERT INTO flex_players(season_id,user_id,division_id) VALUES ('${SEASON}','${payer}','${DIVISION}')`);
    expect((await db.query(`SELECT id FROM flex_players WHERE user_id='${payer}'`)).rows).toHaveLength(1);
    expect(await call(order)).toMatchObject({ fulfilled: true, skipped: false });
  });

  it.each(["league_entry", "tournament_entry"])("activates a paid %s once", async (kind) => {
    const order = uid(nextId++), target = uid(nextId++), payer = uid(nextId++);
    await db.exec(`SELECT set_config('request.jwt.claim.role','service_role',false)`);
    await db.query(`INSERT INTO orders(id,user_id,status,total_cents,currency) VALUES ($1,$2,'paid',3000,'MYR')`, [order, payer]);
    await db.query(`INSERT INTO payments(id,order_id,user_id,provider,status,amount_cents,currency,provider_ref)
      VALUES ($1,$2,$3,'hitpay','succeeded',3000,'MYR',$4)`, [uid(nextId++), order, payer, `test:${order}`]);
    if (kind === "league_entry") {
      await db.query(`INSERT INTO league_teams(id,season_id,captain_user_id,amount_cents,currency,status)
        VALUES ($1,$2,$3,3000,'MYR','pending_payment')`, [target, SEASON, payer]);
    } else {
      await db.query(`INSERT INTO tournament_registrations(id,tournament_id,user_id,status,amount_cents)
        VALUES ($1,$2,$3,'pending_payment',3000)`, [target, TOURNAMENT, payer]);
    }
    await db.query(`INSERT INTO order_entitlements(order_id,kind,target_id,user_id,amount_cents,currency,competition_season_id,competition_league_id)
      VALUES ($1,$2,$3,$4,3000,'MYR',$5,$6)`, [order, kind, target, payer, SEASON, LEAGUE]);
    expect(await call(order)).toMatchObject({ fulfilled: true, skipped: false });
    expect(await call(order)).toMatchObject({ fulfilled: false, skipped: true });
    const table = kind === "league_entry" ? "league_teams" : "tournament_registrations";
    expect((await db.query<{ status: string }>(`SELECT status::text AS status FROM ${table} WHERE id='${target}'`)).rows[0].status).toBe("confirmed");
  });
});

async function fullTournamentBinding(legacyFulfilled = false) {
  const order = uid(nextId++), target = uid(nextId++), payer = uid(nextId++);
  const tournament = uid(nextId++), occupant = uid(nextId++), payment = uid(nextId++);
  await db.exec("SELECT set_config('request.jwt.claim.role','service_role',false)");
  await db.query("INSERT INTO tournaments(id,max_teams) VALUES ($1,1)", [tournament]);
  await db.query(
    "INSERT INTO tournament_registrations(id,tournament_id,user_id,status,amount_cents) VALUES ($1,$2,$3,'confirmed',3000)",
    [occupant, tournament, OTHER],
  );
  await db.query(
    "INSERT INTO tournament_registrations(id,tournament_id,user_id,status,amount_cents) VALUES ($1,$2,$3,'pending_payment',3000)",
    [target, tournament, payer],
  );
  await db.query("INSERT INTO orders(id,user_id,status,total_cents,currency) VALUES ($1,$2,'paid',3000,'MYR')", [order,payer]);
  await db.query(
    "INSERT INTO payments(id,order_id,user_id,provider,status,amount_cents,currency,provider_ref) VALUES ($1,$2,$3,'hitpay','succeeded',3000,'MYR',$4)",
    [payment,order,payer,"test:" + order],
  );
  await db.query(
    "INSERT INTO order_entitlements(order_id,kind,target_id,user_id,amount_cents,currency) VALUES ($1,'tournament_entry',$2,$3,3000,'MYR')",
    [order,target,payer],
  );
  if (legacyFulfilled) {
    await db.query("UPDATE order_entitlements SET state='fulfilled', fulfilled_at=now() WHERE order_id=$1", [order]);
  }
  return { order, target, payer, tournament, occupant, payment };
}

async function tournamentState(row: Awaited<ReturnType<typeof fullTournamentBinding>>) {
  const order = (await db.query<{ status: string }>("SELECT status::text FROM orders WHERE id=$1", [row.order])).rows[0].status;
  const binding = (await db.query<{ state: string }>("SELECT state FROM order_entitlements WHERE order_id=$1", [row.order])).rows[0].state;
  const registration = (await db.query<{ status: string }>("SELECT status::text FROM tournament_registrations WHERE id=$1", [row.target])).rows[0].status;
  const count = (await db.query<{ teams_joined: number }>("SELECT teams_joined FROM tournaments WHERE id=$1", [row.tournament])).rows[0].teams_joined;
  const audits = (await db.query("SELECT id FROM store_audit_log WHERE action='tournament_entry_confirmed' AND entity_id=$1", [row.payment])).rows.length;
  return { order, binding, registration, count, audits };
}

describe("M6 actual tournament capacity trigger", () => {
  it("recovers an already-paid legacy waitlist only when a place is available", async () => {
    const row = await fullTournamentBinding(true);
    await db.query("UPDATE tournament_registrations SET status='waitlist' WHERE id=$1", [row.target]);
    await expect(call(row.order)).rejects.toThrow(/competition_tournament_capacity_unavailable.*retry/i);
    expect(await tournamentState(row)).toEqual({
      order: "paid", binding: "fulfilled", registration: "waitlist", count: 1, audits: 0,
    });
    await db.query("DELETE FROM tournament_registrations WHERE id=$1", [row.occupant]);
    expect(await call(row.order)).toEqual({ fulfilled: true, skipped: false });
    expect(await tournamentState(row)).toEqual({
      order: "paid", binding: "fulfilled", registration: "confirmed", count: 1, audits: 1,
    });
    expect(await call(row.order)).toEqual({ fulfilled: false, skipped: true });
  });

  it("does not recover a waitlisted entry with a mismatched payer", async () => {
    const row = await fullTournamentBinding(true);
    await db.query("UPDATE tournament_registrations SET status='waitlist', user_id=$2 WHERE id=$1", [row.target, OTHER]);
    await expect(call(row.order)).rejects.toThrow(/competition_target_mismatch/i);
    expect(await tournamentState(row)).toEqual({
      order: "paid", binding: "fulfilled", registration: "waitlist", count: 1, audits: 0,
    });
  });

  it.each([false,true])("keeps paid entry retryable when full (legacy fulfilled binding: %s)", async (legacyFulfilled) => {
    const row = await fullTournamentBinding(legacyFulfilled);
    await expect(call(row.order)).rejects.toThrow(/competition_tournament_capacity_unavailable.*retry/i);
    expect(await tournamentState(row)).toEqual({
      order: "paid", binding: legacyFulfilled ? "fulfilled" : "pending",
      registration: "pending_payment", count: 1, audits: 0,
    });
    await db.query("DELETE FROM tournament_registrations WHERE id=$1", [row.occupant]);
    expect(await call(row.order)).toEqual({ fulfilled: true, skipped: false });
    expect(await tournamentState(row)).toEqual({
      order: "paid", binding: "fulfilled", registration: "confirmed", count: 1, audits: 1,
    });
    expect(await call(row.order)).toEqual({ fulfilled: false, skipped: true });
    expect((await tournamentState(row)).audits).toBe(1);
  });

  it("fulfils an already-confirmed target once without a second capacity transition", async () => {
    const row = await fullTournamentBinding();
    await db.query("DELETE FROM tournament_registrations WHERE id=$1", [row.occupant]);
    await db.query("UPDATE tournament_registrations SET status='confirmed' WHERE id=$1", [row.target]);
    expect(await call(row.order)).toEqual({ fulfilled: true, skipped: false });
    expect(await tournamentState(row)).toEqual({
      order: "paid", binding: "fulfilled", registration: "confirmed", count: 1, audits: 1,
    });
    expect(await call(row.order)).toEqual({ fulfilled: false, skipped: true });
  });
});

async function whatsappOrder(opts: { user?: string | null; status?: string; guestExpires?: string; reservation?: string } = {}) {
  const order = uid(nextId++), guest = uid(nextId++);
  await db.query(`INSERT INTO orders(id,user_id,status,total_cents,currency,guest_token,guest_expires_at,reservation_expires_at,commerce_quote)
    VALUES ($1,$2,$3,3000,'MYR',$4,$5::timestamptz,$6::timestamptz,$7::jsonb)`, [order,
    opts.user === undefined ? PAYER : opts.user, opts.status ?? "pending", guest,
    opts.guestExpires ?? "2099-01-01T00:00:00Z", opts.reservation ?? "2099-01-01T00:00:00Z", JSON.stringify(quote)]);
  return { order, guest };
}

async function whatsappClaim(order: string, caller: string | null, guest: string | null = null, verifiedHash: string | null = quote.quote_hash) {
  const uuidArg = (value: string | null) => value ? `'${value}'::uuid` : "NULL::uuid";
  const hashArg = verifiedHash ? `'${verifiedHash}'::text` : "NULL::text";
  const rows = await asRole<{ result: { payment_id: string; created: boolean } }>("service_role",
    `SELECT public.claim_whatsapp_order('${order}'::uuid,${uuidArg(caller)},${uuidArg(guest)},${hashArg}) AS result`);
  return rows.rows[0].result;
}

describe("WhatsApp claim transaction on real SQL and provider enum", () => {
  it("creates one pending-review claim and reuses the same payment on retry", async () => {
    const { order } = await whatsappOrder();
    const first = await whatsappClaim(order, PAYER);
    const retry = await whatsappClaim(order, PAYER);
    expect(first.created).toBe(true);
    expect(retry).toEqual({ payment_id: first.payment_id, created: false });
    const payments = await db.query<{ provider: string; status: string; provider_ref: string }>(
      `SELECT provider::text, status::text, provider_ref FROM payments WHERE order_id='${order}'`);
    expect(payments.rows).toEqual([{ provider: "whatsapp", status: "pending_review", provider_ref: `whatsapp:${order}` }]);
    expect((await db.query<{ status: string }>(`SELECT status::text FROM orders WHERE id='${order}'`)).rows[0].status).toBe("pending_review");
    expect((await db.query(`SELECT id FROM store_audit_log WHERE entity_id='${first.payment_id}'`)).rows).toHaveLength(1);
  });

  it("refuses wrong-owner, NULL-caller, expired guest and closed order attempts", async () => {
    const owned = await whatsappOrder();
    const guest = await whatsappOrder({ user: null, guestExpires: "2001-01-01T00:00:00Z" });
    const closed = await whatsappOrder({ status: "cancelled" });
    await expect(whatsappClaim(owned.order, OTHER)).rejects.toThrow(/forbidden/i);
    await expect(whatsappClaim(owned.order, null)).rejects.toThrow(/forbidden/i);
    await expect(whatsappClaim(guest.order, null, guest.guest)).rejects.toThrow(/forbidden/i);
    await expect(whatsappClaim(closed.order, PAYER)).rejects.toThrow(/not_payable|closed/i);
    const ids = [owned.order, guest.order, closed.order].map((id) => `'${id}'`).join(",");
    expect((await db.query(`SELECT id FROM payments WHERE order_id IN (${ids})`)).rows).toHaveLength(0);
  });

  it("rolls payment and order state back if a downstream write fails, then allows a retry", async () => {
    const { order } = await whatsappOrder();
    await db.exec(`CREATE FUNCTION test_fail_order_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_order_failure'; END $$;
      CREATE TRIGGER test_fail_order BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION test_fail_order_update()`);
    try { await expect(whatsappClaim(order, PAYER)).rejects.toThrow(/injected_order_failure/); }
    finally { await db.exec(`DROP TRIGGER test_fail_order ON orders; DROP FUNCTION test_fail_order_update()`); }
    expect((await db.query(`SELECT id FROM payments WHERE order_id='${order}'`)).rows).toHaveLength(0);
    expect((await db.query<{ status: string }>(`SELECT status::text FROM orders WHERE id='${order}'`)).rows[0].status).toBe("pending");
    expect((await whatsappClaim(order, PAYER)).created).toBe(true);
  });

  it("rolls a guest payment back when the commerce audit write fails, then succeeds without a fake actor", async () => {
    const { order, guest } = await whatsappOrder({ user: null });
    await db.exec(`CREATE FUNCTION test_fail_store_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_audit_failure'; END $$;
      CREATE TRIGGER test_fail_store_audit BEFORE INSERT ON store_audit_log FOR EACH ROW EXECUTE FUNCTION test_fail_store_audit()`);
    try { await expect(whatsappClaim(order, null, guest)).rejects.toThrow(/injected_audit_failure/); }
    finally { await db.exec(`DROP TRIGGER test_fail_store_audit ON store_audit_log; DROP FUNCTION test_fail_store_audit()`); }
    expect((await db.query(`SELECT id FROM payments WHERE order_id='${order}'`)).rows).toHaveLength(0);
    expect((await db.query<{ status: string }>(`SELECT status::text FROM orders WHERE id='${order}'`)).rows[0].status).toBe("pending");
    const result = await whatsappClaim(order, null, guest);
    expect(result.created).toBe(true);
    const audit = await db.query<{ actor: string | null }>(`SELECT actor FROM store_audit_log WHERE entity_id='${result.payment_id}'`);
    expect(audit.rows).toEqual([{ actor: null }]);
  });

  it("accepts a valid guest token and refuses changed quote totals, missing hash, and an active payment attempt", async () => {
    const guest = await whatsappOrder({ user: null });
    expect((await whatsappClaim(guest.order, null, guest.guest)).created).toBe(true);
    const missing = await whatsappOrder();
    await expect(whatsappClaim(missing.order, PAYER, null, null)).rejects.toThrow(/quote_mismatch/i);
    const changed = await whatsappOrder();
    await db.query(`UPDATE orders SET total_cents=2900 WHERE id=$1`, [changed.order]);
    await expect(whatsappClaim(changed.order, PAYER)).rejects.toThrow(/quote_mismatch/i);
    const attempted = await whatsappOrder();
    await db.query(`INSERT INTO store_payment_attempts(order_id) VALUES ($1)`, [attempted.order]);
    await expect(whatsappClaim(attempted.order, PAYER)).rejects.toThrow(/hitpay_attempt_exists|reconciliation/i);
    expect((await db.query(`SELECT id FROM payments WHERE order_id='${attempted.order}'`)).rows).toHaveLength(0);
  });

  it("accepts an unquoted competition only when its server binding matches the payer and amount", async () => {
    const valid = await whatsappOrder();
    await db.exec(`SELECT set_config('request.jwt.claim.role','service_role',false)`);
    await db.query(`UPDATE orders SET commerce_quote=NULL WHERE id=$1`, [valid.order]);
    await db.query(`INSERT INTO order_entitlements(order_id,kind,target_id,user_id,amount_cents,currency,competition_season_id,competition_league_id)
      VALUES ($1,'flex_entry',$2,$3,3000,'MYR',$2,$4)`, [valid.order, SEASON, PAYER, LEAGUE]);
    expect((await whatsappClaim(valid.order, PAYER, null, null)).created).toBe(true);
    const invalid = await whatsappOrder();
    await db.query(`UPDATE orders SET commerce_quote=NULL WHERE id=$1`, [invalid.order]);
    await db.query(`INSERT INTO order_entitlements(order_id,kind,target_id,user_id,amount_cents,currency,competition_season_id,competition_league_id)
      VALUES ($1,'flex_entry',$2,$3,2999,'MYR',$2,$4)`, [invalid.order, SEASON, PAYER, LEAGUE]);
    await expect(whatsappClaim(invalid.order, PAYER, null, null)).rejects.toThrow(/price_unverified/i);
  });

  it("converges queued duplicate claims on one connection; this does not prove cross-connection concurrency", async () => {
    const { order } = await whatsappOrder();
    await db.exec(`SELECT set_config('request.jwt.claim.role','service_role',false); SET ROLE service_role`);
    try {
      const sql = `SELECT public.claim_whatsapp_order('${order}'::uuid,'${PAYER}'::uuid,NULL::uuid,'${quote.quote_hash}'::text) AS result`;
      const results = await Promise.all([db.query<{ result: { payment_id: string; created: boolean } }>(sql), db.query<{ result: { payment_id: string; created: boolean } }>(sql)]);
      const claims = results.map((r) => r.rows[0].result);
      expect(claims.map((r) => r.created).sort()).toEqual([false, true]);
      expect(claims[0].payment_id).toBe(claims[1].payment_id);
    } finally { await db.exec("RESET ROLE"); }
    expect((await db.query(`SELECT id FROM payments WHERE order_id='${order}'`)).rows).toHaveLength(1);
  });

  it("denies client roles direct execution of the claim RPC", async () => {
    const { order } = await whatsappOrder();
    for (const role of ["anon", "authenticated"]) {
      await expect(asRole(role, `SELECT public.claim_whatsapp_order('${order}'::uuid, NULL::uuid, NULL::uuid, NULL::text)`)).rejects.toThrow(/permission denied/i);
    }
  });
});
