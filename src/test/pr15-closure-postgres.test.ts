import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";

// Real PostgreSQL, target-shaped slices, not a full production-schema claim.
const name = `ilwir-pr15-closure-${process.pid}`;
const run = promisify(execFile);
const file = (path: string) => readFileSync(`supabase/migrations/${path}.sql`, "utf8");
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const args = ["exec", name, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc"];
function sql(text: string) {
  return execFileSync("docker", [...args, text], { encoding: "utf8", stdio: "pipe" }).trim();
}
async function asyncSql(text: string) {
  return (await run("docker", [...args, text])).stdout.trim();
}
const actor = (n: number, text: string) =>
  `SET ROLE authenticated; SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='${uid(n)}'; ${text}`;
const service = (text: string) =>
  `SET ROLE service_role; SET request.jwt.claim.role='service_role'; ${text}`;
const migrations = [
  "20260926100000_session_join_lifecycle",
  "20260926101000_team_registration_authority",
  "20260926102000_refund_local_settlement",
  "20260926103000_support_delivery_outbox",
];
const team = (captain: number, extra = "") =>
  `INSERT INTO league_teams(season_id,name,captain_user_id,amount_cents,discount_pct) VALUES ('${uid(20)}','Team','${uid(captain)}',1000,0) ${extra}`;
const claim = (key: string, amount = 1000, restock = true) =>
  `INSERT INTO refund_requests(order_id,payment_id,idempotency_key,rail_id,amount_cents,status,restock_requested) VALUES ('${uid(30)}','${uid(31)}','${key}','hitpay-online',${amount},'processing',${restock})`;
function resetRefund(status = "paid") {
  sql(`DELETE FROM refund_requests; DELETE FROM orders WHERE refund_of_order_id IS NOT NULL;
    UPDATE orders SET status='${status}',stock_restored=false; UPDATE payments SET status='succeeded'; UPDATE product_variants SET stock=8;`);
}

beforeAll(async () => {
  execFileSync(
    "docker",
    [
      "run",
      "--rm",
      "-d",
      "--name",
      name,
      "-e",
      "POSTGRES_PASSWORD=disposable-test-only",
      "postgres:17-alpine",
    ],
    { stdio: "pipe" },
  );
  for (let i = 0; i < 50; i++) {
    try {
      sql("SELECT 1");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  sql(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('request.jwt.claim.role',true) $$;
    GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role;
    CREATE TYPE participant_status AS ENUM ('joined','attended','waitlist','left','kicked');
    CREATE TYPE session_visibility AS ENUM ('public','club','private');
    CREATE TABLE sessions(id uuid PRIMARY KEY, capacity int, visibility session_visibility DEFAULT 'public', access text,
      club_id uuid,host_id uuid,gender text,joins_locked boolean,status text DEFAULT 'scheduled',end_at timestamptz);
    CREATE TABLE session_participants(session_id uuid,user_id uuid,status participant_status,PRIMARY KEY(session_id,user_id));
    CREATE TABLE session_access_requests(session_id uuid,user_id uuid,status text);
    CREATE TABLE profiles(id uuid PRIMARY KEY,gender text,phone text);
    CREATE FUNCTION is_club_member(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION has_session_invite(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION guard_session_participant_update() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE actor uuid := auth.uid(); BEGIN IF NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'direct_status_denied'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER participant_guard BEFORE UPDATE ON session_participants FOR EACH ROW EXECUTE FUNCTION guard_session_participant_update();
    INSERT INTO sessions(id,capacity,host_id,end_at) VALUES ('${uid(10)}',1,'${uid(9)}',now()+interval '1 hour');
    INSERT INTO profiles VALUES ('${uid(1)}','male','test'),('${uid(2)}','male','test');
    CREATE TABLE league_seasons(id uuid PRIMARY KEY, status text, max_teams int,entry_fee_cents int,currency text);
    CREATE TABLE league_teams(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),season_id uuid REFERENCES league_seasons,
      name text,club_id uuid,captain_user_id uuid,status text DEFAULT 'pending_payment',amount_cents int,
      discount_pct int DEFAULT 0,discount_source_tier text,featured boolean DEFAULT false,payment_method text,
      payment_ref text,approved_by uuid,approved_at timestamptz,UNIQUE(season_id,captain_user_id));
    CREATE TABLE league_team_players(team_id uuid REFERENCES league_teams,user_id uuid REFERENCES profiles,added_by uuid,PRIMARY KEY(team_id,user_id));
    CREATE TABLE order_entitlements(kind text,target_id uuid,user_id uuid,amount_cents integer,currency text);
    GRANT SELECT,INSERT,UPDATE ON league_teams TO authenticated;
    INSERT INTO league_seasons VALUES ('${uid(20)}','open',1,1000,'MYR');
    CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text, total_cents int, currency text,
      stock_restored boolean DEFAULT false,commerce_quote jsonb,user_id uuid, notes text,
      commission_cents int DEFAULT 100,net_to_organizer_cents int DEFAULT 900,organizer_user_id uuid,
      commission_rate_bps_snapshot int,refund_of_order_id uuid UNIQUE);
    CREATE TABLE payments(id uuid PRIMARY KEY,order_id uuid REFERENCES orders,status text,amount_cents int,provider_ref text);
    CREATE TABLE refund_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id uuid REFERENCES orders,
      idempotency_key text UNIQUE,rail_id text,amount_cents int,reason text,status text,provider_ref text,
      response_payload jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
    GRANT INSERT,UPDATE ON refund_requests TO authenticated;
    CREATE TABLE products(id uuid PRIMARY KEY,product_kind text,preorder boolean DEFAULT false);
    CREATE TABLE product_variants(id uuid PRIMARY KEY,product_id uuid REFERENCES products,stock int);
    CREATE TABLE order_items(order_id uuid,variant_id uuid,quantity int);
    INSERT INTO products VALUES ('${uid(32)}','physical',false);
    INSERT INTO product_variants VALUES ('${uid(33)}','${uid(32)}',8);
    INSERT INTO orders(id,status,total_cents,currency) VALUES ('${uid(30)}','paid',1000,'MYR');
    INSERT INTO payments VALUES ('${uid(31)}','${uid(30)}','succeeded',1000,'ORIGINAL');
    INSERT INTO order_items VALUES ('${uid(30)}','${uid(33)}',2);
    CREATE TYPE notification_category AS ENUM ('support');
    CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,type text,title text,body text,link text,data jsonb);
    CREATE TABLE notification_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,title text,body text,url text,
      category text,status text,delivered_at timestamptz NOT NULL DEFAULT now(),dedupe_key text);
    CREATE TABLE notification_deliveries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,notification_id uuid,
      category notification_category,priority smallint,dedup_key text,UNIQUE(user_id,category,dedup_key));
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE TABLE support_threads(id uuid PRIMARY KEY,user_id uuid,last_message_at timestamptz,updated_at timestamptz,
      admin_unread_count int DEFAULT 0,user_unread_count int DEFAULT 0);
    CREATE TABLE support_messages(id uuid PRIMARY KEY,thread_id uuid REFERENCES support_threads,sender_id uuid,sender_role text,body text,created_at timestamptz DEFAULT now());
    INSERT INTO user_roles VALUES ('${uid(9)}','admin'),('${uid(9)}','super_admin');
    INSERT INTO support_threads(id,user_id) VALUES ('${uid(40)}','${uid(1)}');
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;`);
  sql(file("20260915100000_join_session_current_gender_and_kicked_guard"));
  sql(file("20260915120000_join_session_guarded_rejoin"));
  // Negative control: the original direct RPC admits a cancelled session.
  sql(`UPDATE sessions SET status='cancelled';`);
  expect(sql(actor(1, `SELECT join_session('${uid(10)}')`))).toContain("joined");
  sql("TRUNCATE session_participants; UPDATE sessions SET status='scheduled';");
  // Direct INSERT accepted an arbitrary confirmed underpriced row before repair.
  sql(
    actor(
      1,
      `INSERT INTO league_teams(season_id,name,captain_user_id,amount_cents,status) VALUES ('${uid(20)}','Forged','${uid(1)}',1,'confirmed')`,
    ),
  );
  sql("TRUNCATE league_teams CASCADE;");
  sql(file("20260923093000_restock_purchase_snapshot_repair"));
  const reversal = file("20260621035513_3b4550bc-e884-435f-8953-ea563c237f67");
  sql(
    reversal.slice(
      reversal.indexOf("CREATE OR REPLACE FUNCTION public.create_order_refund_reversal"),
      reversal.indexOf("CREATE OR REPLACE FUNCTION public.create_registration_refund_reversal"),
    ),
  );
  const support = file("20260921090000_support_notification_fanout_repair");
  sql(
    support.slice(
      support.indexOf("CREATE OR REPLACE FUNCTION public.support_body_looks_sensitive"),
      support.indexOf(
        "-- ---------------------------------------------------------------------------\n-- 3.",
      ),
    ),
  );
  for (const migration of migrations) sql(file(migration));
  sql(
    "CREATE TRIGGER support_after_message_trg AFTER INSERT ON support_messages FOR EACH ROW EXECUTE FUNCTION support_after_message();",
  );
}, 60000);
afterAll(() => {
  execFileSync("docker", ["rm", "-f", name], { stdio: "pipe" });
});

describe.sequential("PR15 direct authority and recovery on PostgreSQL 17", () => {
  it.each(["cancelled", "completed"])("rejects direct admission to %s", (status) => {
    sql(`UPDATE sessions SET status='${status}';`);
    expect(() => sql(actor(1, `SELECT join_session('${uid(10)}')`))).toThrow(/closed or has ended/);
    expect(sql("SELECT count(*) FROM session_participants")).toBe("0");
  });
  it("rejects expiry and preserves permitted left-rejoin", () => {
    sql("UPDATE sessions SET status='scheduled',end_at=now()-interval '1 second';");
    expect(() => sql(actor(1, `SELECT join_session('${uid(10)}')`))).toThrow(/closed or has ended/);
    sql(
      `UPDATE sessions SET end_at=now()+interval '1 hour'; INSERT INTO session_participants VALUES ('${uid(10)}','${uid(1)}','left')`,
    );
    expect(sql(actor(1, `SELECT join_session('${uid(10)}')`))).toContain("joined");
  });
  it("serializes last slot and returns waitlist for the other caller", async () => {
    sql("TRUNCATE session_participants;");
    const results = await Promise.all(
      [1, 2].map((n) => asyncSql(actor(n, `SELECT join_session('${uid(10)}')`))),
    );
    expect(results.filter((x) => x.endsWith("joined"))).toHaveLength(1);
    expect(results.filter((x) => x.endsWith("waitlist"))).toHaveLength(1);
  });
  it("rechecks lifecycle after a join waits behind the session lock", async () => {
    sql("TRUNCATE session_participants;");
    const lock = asyncSql(
      "BEGIN; UPDATE sessions SET status='cancelled'; SELECT pg_sleep(2); COMMIT;",
    );
    let waiting = false;
    for (let n = 0; n < 15; n++) {
      if (sql("SELECT count(*) FROM pg_stat_activity WHERE wait_event='PgSleep'") !== "0") {
        waiting = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    expect(waiting).toBe(true);
    await expect(asyncSql(actor(1, `SELECT join_session('${uid(10)}')`))).rejects.toThrow(
      /closed or has ended/,
    );
    await lock;
    expect(sql("SELECT count(*) FROM session_participants")).toBe("0");
  });
  it("direct captain/organizer insert and service RPC privilege escalation are denied", () => {
    for (const n of [1, 9]) expect(() => sql(actor(n, team(n)))).toThrow(/permission denied/);
    expect(() => sql(actor(1, "SELECT register_league_team('{}','{}')"))).toThrow(
      /permission denied/,
    );
  });
  it("two service registrations for the last place have exactly one winner", async () => {
    const results = await Promise.allSettled([1, 2].map((n) => asyncSql(service(team(n)))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(sql("SELECT count(*) FROM league_teams")).toBe("1");
    expect(sql("SELECT status || ':' || currency FROM league_teams")).toBe("pending_payment:MYR");
  });
  it("rejects direct price/status updates and underpriced service inserts", () => {
    expect(() => sql(actor(9, "UPDATE league_teams SET amount_cents=1"))).toThrow(
      /snapshot_immutable/,
    );
    expect(() => sql(actor(9, "UPDATE league_teams SET status='confirmed'"))).toThrow(
      /payment_authority_required/,
    );
    sql("TRUNCATE league_teams CASCADE;");
    expect(() => sql(service(team(1).replace(",1000,0", ",1,0")))).toThrow(/price_changed/);
  });
  it("team and roster roll back together, then valid registration succeeds", () => {
    const payload = JSON.stringify({
      season_id: uid(20),
      name: "Valid",
      captain_user_id: uid(1),
      amount_cents: 1000,
      discount_pct: 0,
    });
    expect(() =>
      sql(
        service(
          `SELECT register_league_team('${payload}',ARRAY['${uid(1)}','${uid(999)}']::uuid[])`,
        ),
      ),
    ).toThrow(/foreign key/);
    expect(sql("SELECT count(*) FROM league_teams")).toBe("0");
    sql(
      service(`SELECT register_league_team('${payload}',ARRAY['${uid(1)}','${uid(2)}']::uuid[])`),
    );
    expect(sql("SELECT count(*) FROM league_team_players")).toBe("2");
  });
  it("cannot resurrect a withdrawn paid team", () => {
    sql(service("UPDATE league_teams SET status='withdrawn'"));
    expect(() => sql(service("UPDATE league_teams SET status='confirmed'"))).toThrow(
      /withdrawal_is_terminal/,
    );
  });
  it("repairs a legacy currency only from an unambiguous persisted checkout snapshot", () => {
    // Simulate a row that predates the added currency column, not a new entry.
    sql(`ALTER TABLE league_teams DISABLE TRIGGER guard_league_team_registration;
      UPDATE league_teams SET currency=NULL; ALTER TABLE league_teams ENABLE TRIGGER guard_league_team_registration;
      INSERT INTO order_entitlements SELECT 'league_entry',id,captain_user_id,amount_cents,'MYR' FROM league_teams;`);
    const id = sql("SELECT id FROM league_teams");
    expect(() => sql(service("UPDATE league_teams SET currency='USD'"))).toThrow(
      /snapshot_immutable/,
    );
    expect(sql(service(`SELECT bind_legacy_team_currency('${id}')`))).toMatch(/MYR$/);
  });
  it("refund ledger is not client-forgeable and distinct-key claims serialize", async () => {
    expect(() => sql(actor(9, claim("forged")))).toThrow(/permission denied/);
    const results = await Promise.allSettled(
      ["refund-a", "refund-b"].map((k) => asyncSql(service(claim(k)))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(sql("SELECT count(*) FROM refund_requests")).toBe("1");
  });
  it("requires provider success before settlement", () => {
    const key = sql("SELECT idempotency_key FROM refund_requests");
    expect(() => sql(service(`SELECT settle_order_refund('${key}')`))).toThrow(
      /provider_confirmation_required/,
    );
    expect(() => sql(actor(9, `SELECT settle_order_refund('${key}')`))).toThrow(
      /permission denied/,
    );
  });
  it("failure after restock rolls back all local effects; retry restores exactly once", async () => {
    const key = sql("SELECT idempotency_key FROM refund_requests");
    sql("UPDATE refund_requests SET status='refunded',provider_ref='REFUND-ONLY';");
    sql(`CREATE FUNCTION fail_reversal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.refund_of_order_id IS NOT NULL THEN RAISE EXCEPTION 'injected_reversal_failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_reversal BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION fail_reversal();`);
    expect(() => sql(service(`SELECT settle_order_refund('${key}')`))).toThrow(
      /injected_reversal_failure/,
    );
    expect(sql("SELECT stock FROM product_variants")).toBe("8");
    expect(sql("SELECT status FROM payments")).toBe("succeeded");
    expect(sql("SELECT settled_at IS NULL FROM refund_requests")).toBe("t");
    sql("DROP TRIGGER fail_reversal ON orders;");
    await Promise.all([1, 2].map(() => asyncSql(service(`SELECT settle_order_refund('${key}')`))));
    expect(sql("SELECT stock FROM product_variants")).toBe("10");
    expect(sql("SELECT count(*) FROM orders WHERE refund_of_order_id IS NOT NULL")).toBe("1");
    expect(sql("SELECT provider_ref || ':' || status FROM payments")).toBe("ORIGINAL:refunded");
  });
  it("webhook external partial/full snapshots reconcile atomically without restocking", () => {
    resetRefund();
    sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',400)`));
    expect(sql("SELECT status FROM payments")).toBe("succeeded");
    expect(sql("SELECT amount_cents FROM refund_requests")).toBe("400");
    sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',1000)`));
    sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',1000)`));
    expect(sql("SELECT sum(amount_cents) FROM refund_requests")).toBe("1000");
    expect(sql("SELECT count(*) FROM orders WHERE refund_of_order_id IS NOT NULL")).toBe("1");
    expect(sql("SELECT status FROM payments")).toBe("refunded");
    expect(sql("SELECT stock FROM product_variants")).toBe("8");
  });
  it("webhook-first delivery cannot double-count an in-flight app refund", () => {
    resetRefund();
    sql(service(claim("app-in-flight")));
    expect(() => sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',1000)`))).toThrow(
      /app_outcome_requires_reconciliation/,
    );
    expect(sql("SELECT count(*) FROM refund_requests")).toBe("1");
    sql("UPDATE refund_requests SET status='refunded',provider_ref='PROVIDER-REFUND';");
    sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',1000)`));
    expect(sql("SELECT count(*) FROM refund_requests")).toBe("1");
    expect(sql("SELECT stock FROM product_variants")).toBe("10");
  });
  it("equal partial snapshot repairs local settlement without adding money", () => {
    resetRefund();
    sql(service(claim("partial-incomplete", 400, false)));
    sql("UPDATE refund_requests SET status='refunded',provider_ref='PROVIDER-REFUND';");
    sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',400)`));
    expect(sql("SELECT count(*) FROM refund_requests")).toBe("1");
    expect(sql("SELECT settled_at IS NOT NULL FROM refund_requests")).toBe("t");
    expect(sql("SELECT status FROM payments")).toBe("succeeded");
  });
  it("shipping during a provider call wins over the earlier restock intent", () => {
    resetRefund("packed");
    sql(service(claim("shipped-race")));
    sql(
      "UPDATE orders SET status='shipped'; UPDATE refund_requests SET status='refunded',provider_ref='PROVIDER-REFUND';",
    );
    sql(service(`SELECT record_hitpay_refund_snapshot('${uid(31)}',1000)`));
    sql(service("SELECT settle_order_refund('shipped-race')"));
    expect(sql("SELECT stock FROM product_variants")).toBe("8");
  });
  it("already-refunded order with lost fulfilment history does not guess restock", () => {
    resetRefund();
    sql(service(claim("ambiguous-stock")));
    sql(
      "UPDATE orders SET status='refunded'; UPDATE refund_requests SET status='refunded',provider_ref='PROVIDER-REFUND';",
    );
    expect(() => sql(service("SELECT settle_order_refund('ambiguous-stock')"))).toThrow(
      /fulfilment_history_requires_review/,
    );
    expect(sql("SELECT stock FROM product_variants")).toBe("8");
  });
  it("message commit creates one redacted inbox notice plus independent push/email jobs per staff", () => {
    sql(
      `INSERT INTO support_messages VALUES ('${uid(41)}','${uid(40)}','${uid(1)}','user','otp 123456',now())`,
    );
    expect(sql("SELECT count(*) FROM notifications WHERE type='support_message'")).toBe("1");
    expect(sql("SELECT count(*) FROM support_delivery_jobs")).toBe("2");
    expect(sql("SELECT delivered_at IS NULL FROM notification_history")).toBe("t");
    expect(sql("SELECT body FROM notifications WHERE type='support_message'")).not.toContain(
      "123456",
    );
    expect(() => sql(actor(1, "SELECT claim_support_deliveries()"))).toThrow(/permission denied/);
  });
  it("concurrent workers claim disjoint jobs and expired leases are reclaimable", async () => {
    const results = await Promise.all(
      [1, 2].map(() => asyncSql(service("SELECT id FROM claim_support_deliveries()"))),
    );
    const ids = results.flatMap((s) => s.split("\n").filter((s) => /^[0-9a-f-]{36}$/.test(s)));
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    sql("UPDATE support_delivery_jobs SET lease_until=now()-interval '1 minute'");
    expect(sql(service("SELECT count(*) FROM claim_support_deliveries()"))).toMatch(/2$/);
  });
  it("reply creates only the customer's push, never another staff-email loop", () => {
    sql(
      `INSERT INTO support_messages VALUES ('${uid(42)}','${uid(40)}','${uid(9)}','admin','reply',now())`,
    );
    expect(
      sql(
        `SELECT channel || ':' || user_id FROM support_delivery_jobs WHERE message_id='${uid(42)}'`,
      ),
    ).toBe(`push:${uid(1)}`);
  });
});
