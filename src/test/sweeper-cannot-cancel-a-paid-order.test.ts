import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * The sweeper cancelled orders that were paid for.
 *
 * At 2026-09-05T04:50:00.673805Z one run abandoned 20 stale orders in a single
 * write. Among them: `f1787c52`, which has `payments.status = 'succeeded'` - a
 * real, confirmed HitPay payment - plus `de428eb9` and `22a49f6d`, each with a
 * signature-valid webhook that returned 200.
 *
 * The docstring had promised "after 15 min with no succeeded payment" for
 * months. The query never checked for a payment. So the file described the
 * guard that these tests now enforce; reading the comment would have told you
 * the code was correct.
 *
 * Every test below drives the real route handler.
 */

const state = vi.hoisted(() => ({
  candidates: [] as Array<{ id: string }>,
  payments: [] as Array<{ order_id: string; status: string }>,
  webhooks: [] as Array<{
    order_id: string;
    event_type: string;
    http_status: number;
    signature_valid: boolean;
  }>,
  paymentsError: null as { message: string } | null,
  webhooksError: null as { message: string } | null,
  /** live provider payment pages (Signal 3): order_ids with a `ready` attempt. */
  attempts: [] as Array<{ order_id: string }>,
  attemptsError: null as { message: string } | null,
  /** ids actually handed to the UPDATE. This is the assertion that matters. */
  sweptIds: [] as string[],
  updateGuardedOnPending: false,
}));

vi.mock("@/lib/cron-auth.server", () => ({
  requireCronAuth: async () => null,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "orders") {
        let updating: string[] | null = null;
        const b: any = {
          select: () => b,
          update: () => {
            updating = [];
            return b;
          },
          in: (_col: string, ids: string[]) => {
            if (updating) {
              updating = ids;
              state.sweptIds = ids;
            }
            return b;
          },
          eq: (col: string, val: unknown) => {
            if (updating && col === "status" && val === "pending") {
              state.updateGuardedOnPending = true;
            }
            return b;
          },
          lt: () => b,
          then: (resolve: any) =>
            resolve(
              updating
                ? { data: updating.map((id) => ({ id })), error: null }
                : { data: state.candidates, error: null },
            ),
        };
        return b;
      }
      if (table === "payments") {
        const b: any = {
          select: () => b,
          in: () => b,
          then: (resolve: any) =>
            resolve({ data: state.payments, error: state.paymentsError }),
        };
        return b;
      }
      if (table === "webhook_events") {
        const b: any = {
          select: () => b,
          in: () => b,
          eq: () => b,
          then: (resolve: any) =>
            resolve({ data: state.webhooks, error: state.webhooksError }),
        };
        return b;
      }
      // Signal 3 (added after this suite was written — the mock predates the
      // source): live `ready` provider attempts protect their orders. Same
      // chainable shape the route uses: select/in/eq/gte/then.
      if (table === "store_payment_attempts") {
        const b: any = {
          select: () => b,
          in: () => b,
          eq: () => b,
          gte: () => b,
          then: (resolve: any) =>
            resolve({ data: state.attempts, error: state.attemptsError }),
        };
        return b;
      }
      throw new Error(`unexpected table ${table}`);
    },
  },
}));

async function runSweep() {
  const { Route } = await import("@/routes/api.public.hooks.sweep-pending-orders");
  const handler = (Route.options as any).server?.handlers?.POST;
  expect(handler).toBeDefined();
  const res = await handler({
    request: new Request("http://localhost/api/public/hooks/sweep-pending-orders", {
      method: "POST",
    }),
  });
  return { res, body: await res.json() };
}

describe("the sweeper cannot cancel an order somebody paid for", () => {
  beforeEach(() => {
    state.candidates = [];
    state.payments = [];
    state.webhooks = [];
    state.paymentsError = null;
    state.webhooksError = null;
    state.attempts = [];
    state.attemptsError = null;
    state.sweptIds = [];
    state.updateGuardedOnPending = false;
    vi.resetModules();
  });

  it("spares an order with a succeeded payment — the f1787c52 case", async () => {
    state.candidates = [{ id: "f1787c52" }, { id: "genuinely-stale" }];
    state.payments = [{ order_id: "f1787c52", status: "succeeded" }];

    const { body } = await runSweep();

    expect(state.sweptIds).toEqual(["genuinely-stale"]);
    expect(state.sweptIds).not.toContain("f1787c52");
    expect(body.protected).toBe(1);
  });

  it("spares an order with a verified 2xx webhook and no payment row — the de428eb9 case", async () => {
    // These orders had no payments row at all, so a payment-only guard would
    // still have cancelled them. That is why the two signals are independent.
    state.candidates = [{ id: "de428eb9" }, { id: "genuinely-stale" }];
    state.payments = [];
    state.webhooks = [
      { order_id: "de428eb9", event_type: "completed", http_status: 200, signature_valid: true },
    ];

    const { body } = await runSweep();

    expect(state.sweptIds).toEqual(["genuinely-stale"]);
    expect(body.protected).toBe(1);
  });

  it("spares a DuitNow receipt awaiting review", async () => {
    state.candidates = [{ id: "duitnow-1" }];
    state.payments = [{ order_id: "duitnow-1", status: "pending_review" }];

    await runSweep();

    expect(state.sweptIds).toEqual([]);
  });

  it("NEGATIVE CONTROL: with no payment and no verified webhook, the order IS swept", async () => {
    // Without this, every test above would pass on a sweeper that never sweeps
    // anything at all.
    state.candidates = [{ id: "abandoned-for-real" }];
    state.payments = [];
    state.webhooks = [];

    const { body } = await runSweep();

    expect(state.sweptIds).toEqual(["abandoned-for-real"]);
    expect(body.swept).toBe(1);
    expect(body.protected).toBe(0);
  });

  it("NEGATIVE CONTROL: a failed webhook does not protect anything", async () => {
    state.candidates = [{ id: "failed-hook" }];
    state.webhooks = [
      // right order, wrong outcome: rejected signature, and a non-2xx reply
      { order_id: "failed-hook", event_type: "completed", http_status: 401, signature_valid: false },
    ];

    await runSweep();

    expect(state.sweptIds).toEqual(["failed-hook"]);
  });

  it("does not treat a non-terminal topic as proof of payment", async () => {
    state.candidates = [{ id: "created-only" }];
    state.webhooks = [
      { order_id: "created-only", event_type: "created", http_status: 200, signature_valid: true },
    ];

    await runSweep();

    expect(state.sweptIds).toEqual(["created-only"]);
  });

  it("spares an order with a live ready payment attempt — user inside banking app", async () => {
    // Signal 3: a `ready` attempt means the user opened HitPay and may still
    // be inside their banking app. Sweeping at 15 min would release inventory
    // mid-payment. No payment row and no webhook — the attempt alone protects.
    state.candidates = [{ id: "in-banking-app" }, { id: "genuinely-stale" }];
    state.payments = [];
    state.webhooks = [];
    state.attempts = [{ order_id: "in-banking-app" }];

    const { body } = await runSweep();

    expect(state.sweptIds).toEqual(["genuinely-stale"]);
    expect(state.sweptIds).not.toContain("in-banking-app");
    expect(body.protected).toBe(1);
  });

  it("fails closed and sweeps nothing when the attempt guard cannot be read", async () => {
    state.candidates = [{ id: "anything" }];
    state.attemptsError = { message: "connection reset" };

    const { res, body } = await runSweep();

    expect(res.status).toBe(500);
    expect(state.sweptIds).toEqual([]);
    expect(body.error).toContain("swept nothing");
  });

  it("fails closed and sweeps nothing when the payment guard cannot be read", async () => {
    // Sweeping blind is how a paid order gets cancelled. Doing nothing this
    // cycle costs nothing; the next run picks it up.
    state.candidates = [{ id: "anything" }];
    state.paymentsError = { message: "connection reset" };

    const { res, body } = await runSweep();

    expect(res.status).toBe(500);
    expect(state.sweptIds).toEqual([]);
    expect(body.error).toContain("swept nothing");
  });

  it("still guards the write on status=pending, so a race cannot clobber a paid order", async () => {
    state.candidates = [{ id: "racy" }];

    await runSweep();

    expect(state.updateGuardedOnPending).toBe(true);
  });

  it("is safe to run twice: the second run finds nothing left to sweep and writes nothing", async () => {
    state.candidates = [{ id: "stale-a" }, { id: "stale-b" }];

    const first = await runSweep();
    expect(first.body.swept).toBe(2);
    expect(state.sweptIds).toEqual(["stale-a", "stale-b"]);

    // The UPDATE made both orders `abandoned`, so the next candidate read is empty.
    state.candidates = [];
    state.sweptIds = [];
    vi.resetModules();

    const second = await runSweep();
    expect(second.res.status).toBe(200);
    expect(state.sweptIds).toEqual([]);
    expect(second.body.swept).toBe(0);
  });
});
