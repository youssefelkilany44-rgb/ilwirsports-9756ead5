import { describe, expect, it, vi, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";

/**
 * B7 / S-X02 / 009 T033+T034: HitPay webhook idempotency with GENUINE server-raised 23505.
 *
 * What this file proves, and how:
 *  1. The test provisions its OWN ephemeral Postgres (`postgres:16-alpine`,
 *     container `ilwir-hitpay-23505-<pid>`) in `beforeAll` and removes it in
 *     `afterAll`. It never touches another project's container.
 *  2. The table DDL mirrors production migration
 *     `20260620051026_hitpay_webhook_events` — same columns, same constraint
 *     name `hitpay_webhook_events_uniq` on `(payment_request_id, event_type)`.
 *  3. The `supabaseAdmin.from("hitpay_webhook_events").insert` mock is a thin
 *     transport adapter: it forwards the row to the ephemeral server via
 *     `psql -v VERBOSITY=verbose` and maps the SERVER's `23505` text to
 *     `{ code: "23505" }`. The code originates server-side; the mock cannot
 *     invent it. (`psql` only prints the SQLSTATE with `VERBOSITY=verbose`.)
 *  4. The duplicate-delivery test therefore exercises the real production
 *     branch: `recordHitpayWebhookEvent` sees `code === "23505"` raised by a
 *     real unique index and the handler returns `duplicate ignored`.
 *  5. Control test (T034): on a scratch table the suite proves 23505, DROPs
 *     the constraint, proves the duplicate is then ACCEPTED, and re-checks
 *     the main table still carries its constraint. A constraint test that
 *     passes without the constraint proves nothing — this one cannot.
 *
 * Environment: requires the `docker` CLI with a running daemon (the image
 * `postgres:16-alpine` is pulled on first run). Without docker the
 * server-proof describes SKIP loudly — they never fake-pass.
 */

const CONTAINER = `ilwir-hitpay-23505-${process.pid}`;
const PG_USER = "postgres";
const PG_DB = "postgres";
const PG_PASSWORD = "hitpay_test_pw_23505";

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
    "[hitpay-23505] SKIP: docker CLI/daemon unavailable — server-proof tests skip, nothing asserts 23505.",
  );
}

const esc = (s: unknown): string => String(s ?? "").replaceAll("'", "''");

function psqlExec(sql: string, attempts = 5): string {
  for (let i = 0; i < attempts; i++) {
    try {
      return execFileSync(
        "docker",
        ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-v", "VERBOSITY=verbose", "-v", "ON_ERROR_STOP=1", "-c", sql],
        { stdio: "pipe" },
      ).toString("utf8");
    } catch (err: any) {
      if (i === attempts - 1 || String(err?.stderr || err?.message).includes("23505")) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
  throw new Error("psqlExec failed after retries");
}

function psqlQuery(sql: string, attempts = 5): string {
  for (let i = 0; i < attempts; i++) {
    try {
      return execFileSync(
        "docker",
        ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", PG_DB, "-tAc", sql],
        { stdio: "pipe" },
      )
        .toString("utf8")
        .trim();
    } catch (err) {
      if (i === attempts - 1) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
  throw new Error("psqlQuery failed after retries");
}

function stanzaOf(err: unknown): string {
  const anyErr = err as { stderr?: unknown; stdout?: unknown; message?: unknown };
  const parts: string[] = [];
  if (anyErr.stderr) parts.push(String(anyErr.stderr));
  if (anyErr.stdout) parts.push(String(anyErr.stdout));
  if (anyErr.message) parts.push(String(anyErr.message));
  return parts.join("\n");
}

/** Insert one event row against the EPHEMERAL server; returns the mapped error. */
function serverInsert(
  paymentRequestId: string,
  eventType: string,
): { error: { code?: string; message?: string } | null } {
  try {
    psqlExec(
      `INSERT INTO public.hitpay_webhook_events (payment_request_id, event_type) VALUES ('${esc(paymentRequestId)}', '${esc(eventType)}');`,
    );
    return { error: null };
  } catch (err) {
    const text = stanzaOf(err);
    if (text.includes("23505")) {
      return { error: { code: "23505", message: text.trim().slice(0, 500) } };
    }
    return { error: { code: "UNKNOWN", message: text.trim().slice(0, 500) } };
  }
}

const pgState = vi.hoisted(() => ({
  container: "",
  webhookEventsCalls: 0,
  ordersUpdates: 0,
  passesInserts: 0,
  /**
   * The order's status as the fake database would report it back.
   *
   * This used to be the literal string "pending" on every read, including the
   * read that follows `.update({ status: "paid" })`. A real Postgres returns the
   * updated row, so the fake was modelling a database that silently refuses
   * every write - which is precisely the production bug (a verified webhook
   * returning 200 over an order that never moved), encoded into the fixture and
   * then asserted as success. The handler now returns 500 when the row does not
   * come back `paid`, so the fake has to behave like the real thing.
   */
  orderStatus: "pending" as string,
  currentPaymentRef: null as string | null,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const createBuilder = (table?: string) => {
    const b: any = {
      select: () => b,
      eq: () => b,
      neq: () => b,
      in: () => b,
      order: () => b,
      limit: () => b,
      single: async () => ({
        data:
          table === "payments"
            ? {
                id: "pay_sandbox_123",
                order_id: "ord_sandbox_123",
                status: "pending",
                currency: "MYR",
                amount_cents: 5000,
                provider: "hitpay",
                provider_ref: pgState.currentPaymentRef ?? "pr_sandbox_789",
              }
            : {
                id: "ord_sandbox_123",
                user_id: "usr_sandbox_456",
                status: pgState.orderStatus,
                currency: "MYR",
                amount: 5000,
                total_cents: 5000,
                payment_intent_id: "pi_sandbox_789",
              },
        error: null,
      }),
      maybeSingle: async () => ({
        data:
          table === "payments"
            ? {
                id: "pay_sandbox_123",
                order_id: "ord_sandbox_123",
                status: "pending",
                currency: "MYR",
                amount_cents: 5000,
                provider: "hitpay",
                provider_ref: pgState.currentPaymentRef ?? "pr_sandbox_789",
              }
            : {
                id: "ord_sandbox_123",
                user_id: "usr_sandbox_456",
                status: pgState.orderStatus,
                currency: "MYR",
                amount: 5000,
                total_cents: 5000,
                payment_intent_id: "pi_sandbox_789",
              },
        error: null,
      }),
      update: (patch: any) => {
        pgState.ordersUpdates++;
        // Mirror what Postgres does: the row read back after an accepted write
        // carries the new value, not the old one.
        if (patch && typeof patch.status === "string") pgState.orderStatus = patch.status;
        return b;
      },
      upsert: () => b,
      insert: async (rows: any) => {
        pgState.passesInserts++;
        return { data: rows, error: null };
      },
      then: (resolve: (val: any) => void) =>
        resolve({ data: [{ id: "ord_sandbox_123" }], error: null }),
    };
    return b;
  };

  const mockAdmin = {
    from: (table: string) => {
      if (table === "hitpay_webhook_events") {
        return {
          // Thin transport adapter: the 23505 below is raised by the
          // ephemeral Postgres server (VERBOSITY=verbose prints the
          // SQLSTATE), never invented here.
          insert: async (row: any) => {
            pgState.webhookEventsCalls++;
            const { execFileSync: run } = await import("node:child_process");
            const q = (s: unknown) => String(s ?? "").replaceAll("'", "''");
            try {
              run(
                "docker",
                [
                  "exec",
                  pgState.container,
                  "psql",
                  "-U",
                  "postgres",
                  "-d",
                  "postgres",
                  "-v",
                  "VERBOSITY=verbose",
                  "-v",
                  "ON_ERROR_STOP=1",
                  "-c",
                  `INSERT INTO public.hitpay_webhook_events (payment_request_id, event_type) VALUES ('${q(row?.payment_request_id)}', '${q(row?.event_type)}');`,
                ],
                { stdio: "pipe" },
              );
              return { error: null };
            } catch (err: any) {
              const text = [err?.stderr, err?.stdout, err?.message]
                .filter(Boolean)
                .map(String)
                .join("\n");
              if (text.includes("23505")) {
                return { error: { code: "23505", message: text.trim().slice(0, 500) } };
              }
              return { error: { code: "UNKNOWN", message: text.trim().slice(0, 500) } };
            }
          },
        };
      }
      return createBuilder(table);
    },
    rpc: async () => ({ data: null, error: null }),
  };

  return { supabaseAdmin: mockAdmin };
});

function signHitpay(payload: Record<string, string>, salt: string): string {
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  return createHmac("sha256", salt).update(src).digest("hex");
}

const describePg = DOCKER_OK ? describe : describe.skip;

describePg("B7 / S-X02 / T033+T034: HitPay idempotency against self-provisioned Postgres", () => {
  const originalSalt = process.env.HITPAY_SALT;
  const TEST_SALT = "hitpay_sandbox_test_salt_secret_987654";

  beforeAll(
    () => {
      pgState.container = CONTAINER;
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
      } catch {
        /* no stale container — fine */
      }
      execFileSync(
        "docker",
        ["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PG_PASSWORD}`, "postgres:16-alpine"],
        { stdio: "pipe" },
      );
      const deadline = Date.now() + 60_000;
      for (;;) {
        try {
          execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", PG_USER], { stdio: "pipe" });
          const out = execFileSync(
            "docker",
            ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", "SELECT 1;"],
            { stdio: "pipe" },
          )
            .toString()
            .trim();
          if (out === "1") break;
        } catch {
          if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready for queries");
        }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
      }
      // DDL mirrors production migration 20260620051026 (same constraint name).
      psqlExec(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
      psqlExec(`DROP TABLE IF EXISTS public.hitpay_webhook_events;`);
      psqlExec(
        `CREATE TABLE public.hitpay_webhook_events (` +
          `id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ` +
          `payment_request_id text NOT NULL, ` +
          `event_type text NOT NULL, ` +
          `raw_payload jsonb, ` +
          `received_at timestamptz NOT NULL DEFAULT now(), ` +
          `CONSTRAINT hitpay_webhook_events_uniq UNIQUE (payment_request_id, event_type));`,
      );
      const constraint = psqlQuery(
        `SELECT constraint_name FROM information_schema.table_constraints ` +
          `WHERE table_name='hitpay_webhook_events' AND constraint_type='UNIQUE';`,
      );
      if (!constraint.includes("hitpay_webhook_events_uniq")) {
        throw new Error(`ephemeral table missing UNIQUE constraint (got: ${constraint || "<none>"})`);
      }
    },
    120_000,
  );

  afterAll(
    () => {
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
      } catch {
        /* teardown best-effort */
      }
      pgState.container = "";
    },
    60_000,
  );

  beforeEach(() => {
    process.env.HITPAY_SALT = TEST_SALT;
    pgState.webhookEventsCalls = 0;
    pgState.ordersUpdates = 0;
    pgState.passesInserts = 0;
    pgState.orderStatus = "pending";
    pgState.currentPaymentRef = null;
    psqlExec(`DELETE FROM public.hitpay_webhook_events;`);
  });

  afterEach(() => {
    process.env.HITPAY_SALT = originalSalt;
    psqlExec(`DELETE FROM public.hitpay_webhook_events;`);
  });

  it("fires a correctly signed webhook twice: first processes, second is a duplicate no-op (200 duplicate ignored)", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    expect(handler).toBeDefined();

    const paymentRequestId = `pr_sandbox_${Date.now()}`;
    pgState.currentPaymentRef = paymentRequestId;
    const basePayload: Record<string, string> = {
      payment_id: paymentRequestId,
      reference_number: "ord_sandbox_123",
      status: "completed",
      amount: "50.00",
      currency: "MYR",
    };
    basePayload.hmac = signHitpay(basePayload, TEST_SALT);

    const req1 = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(basePayload),
    });
    const res1 = await handler({ request: req1 });
    expect(res1.status).toBe(200);
    expect(await res1.text()).not.toBe("duplicate ignored");

    // Row really landed on the ephemeral SERVER (not a Map).
    expect(psqlQuery(`SELECT count(*) FROM public.hitpay_webhook_events WHERE payment_request_id='${esc(paymentRequestId)}';`)).toBe("1");
    const updatesAfterFirst = pgState.ordersUpdates;
    expect(updatesAfterFirst).toBeGreaterThan(0);

    const req2 = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(basePayload),
    });
    const res2 = await handler({ request: req2 });
    expect(res2.status).toBe(200);
    expect(await res2.text()).toBe("duplicate ignored");

    expect(pgState.ordersUpdates).toBe(updatesAfterFirst);
    expect(pgState.webhookEventsCalls).toBe(2);
    expect(psqlQuery(`SELECT count(*) FROM public.hitpay_webhook_events WHERE payment_request_id='${esc(paymentRequestId)}';`)).toBe("1");
  }, 60_000);

  it("negative control 1: unsigned event is rejected fail-closed with HTTP 401", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    const req = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payment_id: "pr_unsigned_999", status: "completed" }),
    });
    const res = await handler({ request: req });
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("Invalid signature");
    expect(pgState.ordersUpdates).toBe(0);
  }, 60_000);

  it("negative control 2: tampered signature is rejected fail-closed with HTTP 401", async () => {
    const { Route } = await import("@/routes/api.public.webhooks.hitpay");
    const handler = (Route.options as any).server?.handlers?.POST;
    const req = new Request("http://localhost/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        payment_id: "pr_tampered_888",
        status: "completed",
        hmac: "deadbeef0000111122223333444455556666777788889999aaaabbbbccccdddd",
      }),
    });
    const res = await handler({ request: req });
    expect(res.status).toBe(401);
    expect(await res.text()).toBe("Invalid signature");
    expect(pgState.ordersUpdates).toBe(0);
  }, 60_000);

  it("T033: the SERVER raises SQLSTATE 23505 on duplicate (payment_request_id, event_type)", () => {
    const key = `pr_server_23505_${Date.now()}`;

    const first = serverInsert(key, "completed");
    expect(first.error).toBeNull();
    expect(psqlQuery(`SELECT count(*) FROM public.hitpay_webhook_events WHERE payment_request_id='${esc(key)}';`)).toBe("1");

    // Same request id but a different event is a different row — key discrimination.
    expect(serverInsert(key, "failed").error).toBeNull();

    // Identical composite key: the SERVER must refuse with 23505.
    const dup = serverInsert(key, "completed");
    expect(dup.error).not.toBeNull();
    expect(dup.error?.code).toBe("23505");
    expect(dup.error?.message).toContain("hitpay_webhook_events_uniq");

    expect(psqlQuery(`SELECT count(*) FROM public.hitpay_webhook_events WHERE payment_request_id='${esc(key)}' AND event_type='completed';`)).toBe("1");
  }, 60_000);

  it("T034 control: DROP the UNIQUE constraint and the duplicate is ACCEPTED — the 23505 comes from the constraint", () => {
    // Scratch table so the main-table proof above is never disturbed.
    psqlExec(`DROP TABLE IF EXISTS public.hitpay_events_control;`);
    psqlExec(
      `CREATE TABLE public.hitpay_events_control (` +
        `payment_request_id text NOT NULL, event_type text NOT NULL, ` +
        `CONSTRAINT hitpay_events_control_uniq UNIQUE (payment_request_id, event_type));`,
    );
    const key = `pr_control_${Date.now()}`;
    const execOn = (table: string, pr: string, ev: string): string => {
      try {
        psqlExec(`INSERT INTO public.${table} (payment_request_id, event_type) VALUES ('${esc(pr)}', '${esc(ev)}');`);
        return "ok";
      } catch (err) {
        return stanzaOf(err).includes("23505") ? "23505" : `other:${stanzaOf(err).slice(0, 120)}`;
      }
    };

    // With the constraint: duplicate raises 23505.
    expect(execOn("hitpay_events_control", key, "completed")).toBe("ok");
    expect(execOn("hitpay_events_control", key, "completed")).toBe("23505");

    // DROP it: the same duplicate is now accepted. If the suite ever
    // claimed 23505 here, it would FAIL — the proof depends on the index.
    psqlExec(`ALTER TABLE public.hitpay_events_control DROP CONSTRAINT hitpay_events_control_uniq;`);
    expect(execOn("hitpay_events_control", key, "completed")).toBe("ok");
    expect(psqlQuery(`SELECT count(*) FROM public.hitpay_events_control WHERE payment_request_id='${esc(key)}';`)).toBe("2");

    // The main table under test still carries its constraint (no vacuous pass).
    const main = psqlQuery(
      `SELECT constraint_name FROM information_schema.table_constraints ` +
        `WHERE table_name='hitpay_webhook_events' AND constraint_type='UNIQUE';`,
    );
    expect(main).toContain("hitpay_webhook_events_uniq");

    psqlExec(`DROP TABLE public.hitpay_events_control;`);
  }, 60_000);
});
