import { describe, expect, it, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";

/**
 * A3 money test: a valid signed HitPay webhook moves a seeded order to paid.
 *
 * This single test would have caught a silent paid-update outage: seed a
 * pending order + pending payment, POST a correctly signed `completed`
 * webhook, assert `orders.status` becomes `paid` (and `payments` becomes
 * `succeeded`) against a REAL ephemeral Postgres. The DB is self-provisioned
 * (`postgres:16-alpine`, container `ilwir-hitpay-paid-<pid>`); nothing touches
 * the live database. Side-effect modules (notifications, receipts, store
 * events) are mocked; the route handler, HMAC verification, idempotency gate
 * and the paid-update statements are all real.
 *
 * Negative control: run with ILWIR_SABOTAGE_PAID_UPDATE=1 and the paid
 * assertion MUST fail (the sabotage makes the orders UPDATE a no-op). A money
 * test that cannot fail proves nothing.
 *
 * Without docker the suite describes SKIP loudly — never fake-pass.
 */

const CONTAINER = `ilwir-hitpay-paid-${process.pid}`;
const PG_USER = "postgres";
const PG_DB = "postgres";
const PG_PASSWORD = "hitpay_test_pw_paid";
const DOCKER_TIMEOUT_MS = 15_000;
const TEST_SALT = "hitpay_money_test_salt_24681357";
const ORDER_ID = "ord_money_1";
const USER_ID = "usr_money_1";

const DOCKER_OK: boolean = (() => {
  try {
    execFileSync("docker", ["info"], { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (!DOCKER_OK) {
  console.warn(
    "[hitpay-paid] SKIP: docker CLI/daemon unavailable — money tests skip, nothing asserts paid.",
  );
}

const esc = (s: unknown): string => String(s ?? "").replaceAll("'", "''");
const lit = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "object") return `'${esc(JSON.stringify(v))}'`;
  return `'${esc(v)}'`;
};

function psqlExec(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "VERBOSITY=verbose", "-v", "ON_ERROR_STOP=1", "-c", sql],
    { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS },
  ).toString("utf8");
}

function psqlQuery(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", sql],
    { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS },
  )
    .toString("utf8")
    .trim();
}

const pgState = vi.hoisted(() => ({ container: "" }));

/** Minimal postgrest-style chain backed by the ephemeral server. */
function chain(table: string) {
  const st: { _table: string; _filters: [string, unknown][]; _patch: Record<string, unknown> | null; _limit: number | null } = {
    _table: table,
    _filters: [] as [string, unknown][],
    _patch: null as Record<string, unknown> | null,
    _limit: null as number | null,
  };
  const b: any = {
    select: () => b,
    eq: (c: string, v: unknown) => {
      st._filters.push([c, v]);
      return b;
    },
    is: (c: string, v: unknown) => {
      st._filters.push([c, v]);
      return b;
    },
    order: () => b,
    limit: (n: number) => {
      st._limit = n;
      return b;
    },
    update: (patch: Record<string, unknown>) => {
      st._patch = patch;
      return b;
    },
    insert: async (row: any) => {
      const rows = Array.isArray(row) ? row : [row];
      try {
        for (const r of rows) {
          const cols = Object.keys(r);
          // Sabotage hook is orders-UPDATE only; inserts always run.
          psqlExec(
            `INSERT INTO public.${st._table} (${cols.join(", ")}) VALUES (${cols.map((c) => lit((r as any)[c])).join(", ")});`,
          );
        }
        return { data: rows, error: null };
      } catch (err: any) {
        const text = [err?.stderr, err?.stdout, err?.message].filter(Boolean).map(String).join("\n");
        if (text.includes("23505")) return { error: { code: "23505", message: text.slice(0, 500) } };
        return { error: { code: "UNKNOWN", message: text.slice(0, 500) } };
      }
    },
    maybeSingle: async () => {
      if (st._patch) {
        if (process.env.ILWIR_SABOTAGE_PAID_UPDATE === "1" && st._table === "orders") {
          return { data: null, error: null }; // negative control: update silently dropped
        }
        const set = Object.entries(st._patch)
          .map(([c, v]) => `${c} = ${lit(v)}`)
          .join(", ");
        const where = st._filters.map(([c, v]) => (v === null ? `${c} IS NULL` : `${c} = ${lit(v)}`)).join(" AND ");
        const row = psqlQuery(
          `UPDATE public.${st._table} SET ${set}${where ? ` WHERE ${where}` : ""} RETURNING row_to_json(${st._table});`,
        );
        const first = row.split("\n").filter(Boolean)[0] ?? "";
        return { data: first ? JSON.parse(first) : null, error: null };
      }
      const where = st._filters.map(([c, v]) => (v === null ? `${c} IS NULL` : `${c} = ${lit(v)}`)).join(" AND ");
      const row = psqlQuery(
        `SELECT row_to_json(t) FROM public.${st._table} AS t${where ? ` WHERE ${where}` : ""}${st._limit ? ` LIMIT ${st._limit}` : ""};`,
      );
      // row_to_json returns one line per row; take the first for maybeSingle.
      const first = row.split("\n").filter(Boolean)[0] ?? "";
      return { data: first ? JSON.parse(first) : null, error: null };
    },
    // Awaited directly (payments status update): run UPDATE, resolve ok.
    then: (resolve: (val: any) => void) => {
      (async () => {
        if (st._patch) {
          const set = Object.entries(st._patch)
            .map(([c, v]) => `${c} = ${lit(v)}`)
            .join(", ");
          const where = st._filters.map(([c, v]) => (v === null ? `${c} IS NULL` : `${c} = ${lit(v)}`)).join(" AND ");
          psqlExec(`UPDATE public.${st._table} SET ${set}${where ? ` WHERE ${where}` : ""};`);
        }
        resolve({ data: null, error: null });
      })();
    },
  };
  return b;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => chain(table),
    rpc: async () => ({ data: null, error: null }),
  },
}));

vi.mock("@/lib/store-events.server", () => ({ recordStoreEvent: async () => ({ ok: true }) }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins: async () => ({ ok: true }) }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true }) }));
vi.mock("@/lib/guest-account.server", () => ({
  handleGuestOrderPaid: async () => ({ ok: true }),
  sendMemberOrderReceipt: async () => ({ ok: true }),
}));
vi.mock("@/lib/membership-emails.server", () => ({ sendMembershipReceipt: async () => ({ ok: true }) }));
vi.mock("@/lib/entry-checkout.server", () => ({
  parseEntryTag: () => null,
  ENTRY_TAG_LEAGUE: "league",
}));

function signHitpay(payload: Record<string, string>, salt: string): string {
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  return createHmac("sha256", salt).update(src).digest("hex");
}

const describePg = DOCKER_OK ? describe : describe.skip;

describePg("A3 money test: signed completed webhook moves a seeded order to paid", () => {
  const originalSalt = process.env.HITPAY_SALT;

  beforeAll(
    () => {
      pgState.container = CONTAINER;
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS });
      } catch {
        /* no stale container — fine */
      }
      execFileSync(
        "docker",
        ["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PG_PASSWORD}`, "postgres:16-alpine"],
        { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS },
      );
      const deadline = Date.now() + 60_000;
      for (;;) {
        try {
          execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", PG_USER], { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS });
          const out = execFileSync(
            "docker",
            ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", "SELECT 1;"],
            { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS },
          )
            .toString()
            .trim();
          if (out === "1") break;
        } catch {
          if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
        }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
      }
      psqlExec(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
      psqlExec(
        `CREATE TABLE public.orders (id text PRIMARY KEY, status text NOT NULL, user_id text, total_cents integer, currency text, notes text, guest_email text, guest_token text, shipping_name text);`,
      );
      psqlExec(
        `CREATE TABLE public.payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id text NOT NULL, provider text NOT NULL, status text NOT NULL, provider_ref text, amount_cents integer, currency text);`,
      );
      psqlExec(
        `CREATE TABLE public.hitpay_webhook_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_request_id text NOT NULL, event_type text NOT NULL, raw_payload jsonb, received_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT hitpay_webhook_events_uniq UNIQUE (payment_request_id, event_type));`,
      );
      psqlExec(
        `CREATE TABLE public.webhook_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text, event_type text, order_id text, payment_id text, signature_valid boolean, http_status integer, payload jsonb, error text);`,
      );
      psqlExec(
        `CREATE TABLE public.payment_audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid, actor_id text, action text NOT NULL, previous_status text, new_status text, reason text, session_id text);`,
      );
    },
    120_000,
  );

  afterAll(
    () => {
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe", timeout: DOCKER_TIMEOUT_MS });
      } catch {
        /* teardown best-effort */
      }
      pgState.container = "";
    },
    60_000,
  );

  beforeEach(() => {
    process.env.HITPAY_SALT = TEST_SALT;
    psqlExec(`DELETE FROM public.payment_audit_logs; DELETE FROM public.webhook_events; DELETE FROM public.hitpay_webhook_events; DELETE FROM public.payments; DELETE FROM public.orders;`);
    psqlExec(
      `INSERT INTO public.orders (id, status, user_id, total_cents, currency, shipping_name) VALUES ('${ORDER_ID}', 'pending', '${USER_ID}', 4990, 'MYR', 'Money Test');`,
    );
    psqlExec(`INSERT INTO public.payments (order_id, provider, status, provider_ref, amount_cents, currency) VALUES ('${ORDER_ID}', 'hitpay', 'pending', 'pr_money_1', 4990, 'MYR');`);
  });

  afterEach(() => {
    process.env.HITPAY_SALT = originalSalt;
  });

  it("seeded pending order + valid signed completed webhook => orders.status paid, payments succeeded", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    expect(handler).toBeDefined();
    const fields: Record<string, string> = {
      reference_number: ORDER_ID,
      status: "completed",
      payment_request_id: "pr_money_1",
      payment_id: "pay_money_1",
      amount: "49.90",
      currency: "MYR",
    };
    fields.hmac = signHitpay(fields, TEST_SALT);
    const body = new URLSearchParams(fields).toString();
    const res = await handler({
      request: new Request("http://localhost/api/public/webhooks/hitpay", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      }),
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("ok");
    // Read back from the REAL ephemeral server — this is the money assertion.
    expect(psqlQuery(`SELECT status FROM public.orders WHERE id='${ORDER_ID}';`)).toBe("paid");
    expect(psqlQuery(`SELECT status FROM public.payments WHERE order_id='${ORDER_ID}';`)).toBe("succeeded");
    // Retry is a no-op, not a double-pay.
    const res2 = await handler({
      request: new Request("http://localhost/api/public/webhooks/hitpay", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      }),
    });
    expect(await res2.text()).toBe("duplicate ignored");
    expect(psqlQuery(`SELECT status FROM public.orders WHERE id='${ORDER_ID}';`)).toBe("paid");
  });

  it("unsigned webhook is refused and the order stays pending", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    expect(handler).toBeDefined();
    const res = await handler({
      request: new Request("http://localhost/api/public/webhooks/hitpay", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ reference_number: ORDER_ID, status: "completed" }).toString(),
      }),
    });
    expect(res.status).toBe(401);
    expect(psqlQuery(`SELECT status FROM public.orders WHERE id='${ORDER_ID}';`)).toBe("pending");
  });
});
