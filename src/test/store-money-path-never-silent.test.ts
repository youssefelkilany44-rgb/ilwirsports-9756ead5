import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import {
  resolveHitpayCredentials,
  assertHitpayReady,
  resolveHitpayMode,
} from "@/lib/hitpay-mode";

/**
 * The store's two silent failures, locked shut.
 *
 * 1. The webhook answered 200 on a rejected order write (fixed in 611640cce).
 * 2. Checkout sent the customer to HitPay on a rejected payments insert. The
 *    `payments` table holds 14 rows against 48 orders and stops at 2026-08-27:
 *    every 2026-09-02/03 order was paid with no local payment row behind it.
 *
 * Both were the same one-line shape - `await supabase.from(x).insert(...)` with
 * `error` never destructured - so these tests are about that shape, plus the
 * credential resolution that has to hold before a sandbox/live toggle is safe.
 */

const insertCalls: any[] = [];
let insertError: { code?: string; message: string } | null = null;
let insertRow: { id: string } | null = { id: "pay_1" };

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      insert: (row: any) => {
        insertCalls.push({ table, row });
        return {
          select: () => ({
            maybeSingle: async () => ({ data: insertRow, error: insertError }),
          }),
          // audit-log inserts are awaited directly, with no .select()
          then: (resolve: any) => resolve({ error: null }),
        };
      },
    }),
  },
}));

describe("HitPay credentials follow the mode", () => {
  it("uses the shared pair when no mode-specific pair exists, so today's setup is unchanged", () => {
    const env = { HITPAY_API_KEY: "shared-key", HITPAY_SALT: "shared-salt" };
    for (const mode of ["sandbox", "live"] as const) {
      const r = resolveHitpayCredentials(mode, env);
      expect(r.ok).toBe(true);
      expect(r.apiKey).toBe("shared-key");
      expect(r.salt).toBe("shared-salt");
    }
  });

  it("prefers the mode-specific pair, which is what makes a toggle safe", () => {
    const env = {
      HITPAY_API_KEY: "shared-key",
      HITPAY_SALT: "shared-salt",
      HITPAY_SANDBOX_API_KEY: "sbx-key",
      HITPAY_SANDBOX_SALT: "sbx-salt",
      HITPAY_LIVE_API_KEY: "live-key",
      HITPAY_LIVE_SALT: "live-salt",
    };
    expect(resolveHitpayCredentials("sandbox", env).apiKey).toBe("sbx-key");
    expect(resolveHitpayCredentials("live", env).apiKey).toBe("live-key");
    // The whole point: flipping the mode never carries the other side's key.
    expect(resolveHitpayCredentials("live", env).apiKey).not.toBe(
      resolveHitpayCredentials("sandbox", env).apiKey,
    );
  });

  it("fails closed and names the missing variable without printing any value", () => {
    const r = resolveHitpayCredentials("live", { HITPAY_LIVE_API_KEY: "live-key" });
    expect(r.ok).toBe(false);
    expect(r.missing.join(" ")).toContain("HITPAY_LIVE_SALT");
    expect(r.reason).not.toContain("live-key");
    expect(r.apiKey).toBe("");
  });

  it("assertHitpayReady stops checkout before a customer reaches an unusable page", () => {
    expect(() => assertHitpayReady("live", {})).toThrow(/no HITPAY_LIVE_API_KEY/);
    expect(() => assertHitpayReady("live", { HITPAY_LIVE_API_KEY: "k", HITPAY_LIVE_SALT: "s" })).not.toThrow();
  });

  it("NEGATIVE CONTROL: an unrecognised HITPAY_MODE is sandbox, never live", () => {
    for (const raw of ["", "LIVE ", "production", "prod", undefined]) {
      const mode = resolveHitpayMode(raw as any);
      if (raw === "LIVE ") expect(mode).toBe("live"); // trimmed + lowercased on purpose
      else expect(mode).toBe("sandbox");
    }
  });
});

describe("recording a payment attempt is never silent", () => {
  beforeEach(() => {
    insertCalls.length = 0;
    insertError = null;
    insertRow = { id: "pay_1" };
    vi.resetModules();
  });

  async function load() {
    return await import("@/lib/payments-record.server");
  }

  it("reports success and writes the row through the admin client", async () => {
    const { recordPendingPayment } = await load();
    const r = await recordPendingPayment({
      orderId: "order-1",
      userId: "user-1",
      provider: "hitpay",
      providerRef: "pr_1",
      amountCents: 12500,
      currency: "MYR",
    });
    expect(r.recorded).toBe(true);
    expect(insertCalls[0].table).toBe("payments");
    expect(insertCalls[0].row.status).toBe("pending");
    expect(insertCalls[0].row.provider_ref).toBe("pr_1");
  });

  it("reports the real Postgres error instead of passing as success", async () => {
    insertError = { code: "42501", message: "new row violates row-level security policy" };
    insertRow = null;
    const { recordPendingPayment } = await load();
    const r = await recordPendingPayment({
      orderId: "order-2",
      userId: "user-1",
      provider: "hitpay",
      providerRef: "pr_2",
      amountCents: 100,
      currency: "MYR",
    });
    expect(r.recorded).toBe(false);
    expect(r.reason).toContain("42501");
    // and it audits, naming the order
    const audit = insertCalls.find((c) => c.table === "payment_audit_logs");
    expect(audit).toBeTruthy();
    expect(audit.row.action).toBe("checkout_payment_row_not_recorded");
    expect(audit.row.reason).toContain("order-2");
  });

  it("treats a zero-row insert as a failure too, not as success", async () => {
    insertError = null;
    insertRow = null;
    const { recordPendingPayment } = await load();
    const r = await recordPendingPayment({
      orderId: "order-3",
      userId: null,
      provider: "hitpay",
      providerRef: "pr_3",
      amountCents: 100,
      currency: "MYR",
    });
    expect(r.recorded).toBe(false);
    expect(r.reason).toBe("insert returned no row");
  });

  it("does not throw: a bookkeeping row must not stop someone paying", async () => {
    insertError = { code: "42501", message: "denied" };
    insertRow = null;
    const { recordPendingPayment } = await load();
    await expect(
      recordPendingPayment({
        orderId: "order-4",
        userId: "u",
        provider: "hitpay",
        providerRef: "pr_4",
        amountCents: 1,
        currency: "MYR",
      }),
    ).resolves.toMatchObject({ recorded: false });
  });
});

describe("no store surface stamps a sandbox payment as live revenue", () => {
  const sources = [
    "src/lib/orders.functions.ts",
    "src/lib/guest-checkout.functions.ts",
    "src/routes/api.public.webhooks.hitpay.ts",
  ];

  it.each(sources)("%s has no hardcoded live mode", (file) => {
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/mode:\s*"live"\s*,/);
  });

  it.each(["src/lib/orders.functions.ts", "src/lib/guest-checkout.functions.ts"])(
    "%s routes HitPay through mandatory atomic ledger completion",
    (file) => {
      const src = readFileSync(file, "utf8");
      expect(src).toContain("return startQuotedStorePayment(");
      const kernel = readFileSync("src/lib/commerce-payment.server.ts", "utf8");
      const create = kernel.indexOf("hitpayPaymentRequestsUrl(mode)");
      expect(create).toBeGreaterThan(-1);
      const complete = kernel.indexOf('"complete_store_payment_attempt"', create);
      expect(complete).toBeGreaterThan(create);
      expect(kernel.indexOf("if (completeError || !completed)", complete)).toBeGreaterThan(complete);
      expect(kernel.indexOf("return result(provider.id, provider.url)", complete)).toBeGreaterThan(complete);
      const migration = readFileSync("supabase/migrations/20260906111000_store_payment_attempts.sql", "utf8");
      expect(migration).toContain("INSERT INTO public.payments(order_id, user_id, provider, provider_ref, amount_cents, currency, status)");
      expect(migration).toContain("RETURNING id INTO _payment_id");
    },
  );

  it("every remaining direct payments insert reads its own error", () => {
    // NEGATIVE CONTROL, and the sharpest evidence in this file: the manual
    // DuitNow path in orders.functions.ts always destructured `error` and threw
    // on it. Same table, same file, two payment methods - and only the HitPay
    // one was silent. So this is not a codebase-wide habit, it was one path.
    const src = readFileSync("src/lib/orders.functions.ts", "utf8");
    const inserts = [...src.matchAll(/\.from\("payments"\)\s*\n?\s*\.insert\(/g)];
    expect(inserts.length).toBeGreaterThan(0);
    for (const match of inserts) {
      const before = src.slice(Math.max(0, match.index! - 200), match.index!);
      const after = src.slice(match.index!, match.index! + 600);
      const readsError = /error:\s*\w*[Ee]rr/.test(before) || /if\s*\(\s*\w*[Ee]rr\w*\s*\)/.test(after);
      expect(readsError, `payments insert at offset ${match.index} ignores its error`).toBe(true);
    }
  });

  it.each(["src/lib/orders.functions.ts", "src/lib/guest-checkout.functions.ts"])(
    "%s fails closed on credentials before creating a payment request",
    (file) => {
      const src = readFileSync(file, "utf8");
      expect(src).toContain("return startQuotedStorePayment(");
      const kernel = readFileSync("src/lib/commerce-payment.server.ts", "utf8");
      expect(kernel.indexOf("assertHitpayReady(mode)")).toBeGreaterThan(-1);
      expect(kernel.indexOf("assertHitpayReady(mode)")).toBeLessThan(kernel.indexOf("await fetch("));
      // Reading the env var directly is what let mode and credentials drift.
      expect(src).not.toContain("process.env.HITPAY_API_KEY");
    },
  );
});

describe("the migration that ends the outage says what it fixes", () => {
  const sql = readFileSync(
    "supabase/migrations/20260906030000_order_notification_cannot_reject_a_payment.sql",
    "utf8",
  );

  it("makes the support notification non-fatal to the order write", () => {
    expect(sql).toMatch(/EXCEPTION WHEN OTHERS THEN/);
    expect(sql).toContain("support notification failed");
    // The order status must still commit.
    expect(sql).toMatch(/RETURN NEW;\s*\nEND;\s*\n\$fn\$/);
  });

  it("lets a trusted server path post without a JWT, and nothing else", () => {
    expect(sql).toContain("ilwir.system_message");
    // The spoofing refusal is still there for every other null-uid caller.
    expect(sql).toMatch(/RAISE EXCEPTION 'unauthenticated' USING ERRCODE = '42501'/);
    // The flag is transaction-local (third argument true) or it could leak.
    expect(sql).toContain("set_config('ilwir.system_message', 'on', true)");
  });
});
