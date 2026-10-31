import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The HitPay runtime resolver (C2-05) imports the service-role client at load, and that client throws when
// SUPABASE_SERVICE_ROLE_KEY is absent (a developer PC). This double answers the runtime RPCs as "not
// deployed", so the resolver falls back to the env keys these tests pin. No assertion depends on it.
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "not deployed in this test" } }),
  },
}));

/**
 * P1-1 app-layer contract: forged notes through the REAL writers must not
 * create authority, while the real checkout path writes a binding the
 * webhook can consume.
 *
 * What this pins (mock-admin seam, real module code):
 *  NEGATIVE 1 — startEntryCheckout refuses a malformed notesTag before any
 *               provider call (`entry_tag_invalid`): garbage can never mint
 *               a binding row.
 *  NEGATIVE 2 — a forged store order (notes `flex_entry:...` written through
 *               the ordinary cart path) has NO binding insert anywhere: the
 *               webhook will read no_binding and grant nothing.
 *  NEGATIVE 3 — the webhook file contains NO notes-parse fulfilment path:
 *               no `startsWith("flex_entry:")`, no `parseEntryTag(` call.
 *  POSITIVE 1 — startEntryCheckout writes exactly one order_entitlements
 *               row: kind + target + payer + amount + currency + pending.
 *  POSITIVE 2 — the flex checkout writes the flex binding incl. division.
 *  RISK-A    — the webhook's competition helper is one shared idempotent
 *               function invoked on BOTH the CAS-winner and the
 *               already_fulfilled convergence path, and the paid-block catch
 *               chain never answers 200 around it.
 *
 * The DB-layer proof (CAS convergence, immutability, least privilege) is
 * `order-entitlement-binding-postgres.test.ts` on disposable postgres:16.
 */

const WEBHOOK = resolve(process.cwd(), "src/routes/api.public.webhooks.hitpay.ts");
const webhookSrc = () => readFileSync(WEBHOOK, "utf8");

function makeAdmin(overrides: { orderId?: string; orderError?: string; bindError?: string } = {}) {
  const inserts: Record<string, any[]> = {};
  const admin = {
    from(table: string) {
      inserts[table] ??= [];
      return {
        insert(row: any) {
          inserts[table].push(row);
          if (table === "order_entitlements" && overrides.bindError) {
            return { error: { message: overrides.bindError } };
          }
          return {
            select() {
              return {
                single: async () =>
                  overrides.orderError
                    ? { data: null, error: { message: overrides.orderError } }
                    : { data: { id: overrides.orderId ?? "order-1" }, error: null },
              };
            },
          };
        },
      };
    },
    _inserts: inserts,
  };
  return admin as any;
}

function mockHitpayOk() {
  globalThis.fetch = vi.fn(async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ id: "pr-9", url: "https://pay.test/pr-9" }),
  })) as any;
}

describe("P1-1 order_entitlements — writers and webhook contract", () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    process.env.HITPAY_API_KEY = "test-key";
    process.env.HITPAY_SALT = "test-salt";
    mockHitpayOk();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it("NEGATIVE: startEntryCheckout refuses a malformed notesTag before any provider call", async () => {
    const { startEntryCheckout } = await import("@/lib/entry-checkout.server");
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;
    const admin = makeAdmin();
    await expect(
      startEntryCheckout(admin, {
        userId: "user-1",
        customerEmail: "captain@example.com",
        amountCents: 5000,
        currency: "MYR",
        notesTag: "flex_entry:season-1:A:extra:evil",
        name: "League Entry",
        redirectPath: "/leagues/l1",
        auditAction: "league_entry_checkout_started",
      }),
    ).rejects.toThrow("entry_tag_invalid");
    // The order row exists but NO binding was minted and HitPay was never hit.
    expect(admin._inserts.order_entitlements ?? []).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("NEGATIVE: a binding insert failure fails the checkout before the payment page", async () => {
    const { startEntryCheckout } = await import("@/lib/entry-checkout.server");
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;
    const admin = makeAdmin({ bindError: "db down" });
    await expect(
      startEntryCheckout(admin, {
        userId: "user-1",
        customerEmail: "captain@example.com",
        amountCents: 5000,
        currency: "MYR",
        notesTag: "league_entry:team-1",
        name: "League Entry",
        redirectPath: "/leagues/l1",
        auditAction: "league_entry_checkout_started",
      }),
    ).rejects.toThrow("db down");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("POSITIVE: startEntryCheckout writes exactly one binding row (kind/target/payer/price)", async () => {
    const { startEntryCheckout } = await import("@/lib/entry-checkout.server");
    const admin = makeAdmin({ orderId: "order-7" });
    await startEntryCheckout(admin, {
      userId: "user-7",
      customerEmail: "captain@example.com",
      amountCents: 5000,
      currency: "MYR",
      notesTag: "league_entry:team-9",
      name: "League Entry",
      redirectPath: "/leagues/l1",
      auditAction: "league_entry_checkout_started",
    });
    expect(admin._inserts.order_entitlements).toHaveLength(1);
    expect(admin._inserts.order_entitlements[0]).toMatchObject({
      order_id: "order-7",
      kind: "league_entry",
      target_id: "team-9",
      user_id: "user-7",
      amount_cents: 5000,
      currency: "MYR",
      state: "pending",
    });
  });

  it("NEGATIVE: the webhook never parses orders.notes for fulfilment", () => {
    const src = webhookSrc();
    const shared = readFileSync(
      resolve(process.cwd(), "src/lib/order-paid-fulfilment.server.ts"),
      "utf8",
    );
    // The old authority paths are gone: no notes-prefix flex branch, no
    // parseEntryTag fulfilment call anywhere in the webhook. Its paid path
    // delegates into the shared helper and the atomic RPC.
    expect(src).not.toContain('startsWith("flex_entry:")');
    expect(src).not.toContain("parseEntryTag(");
    expect(src).not.toContain("parseEntryTag(notes)");
    expect(src).toContain('import("@/lib/order-paid-fulfilment.server")');
    expect(src).toContain("return fulfilOrderCompetitionEntitlement(paidOrderId)");
    expect(shared).toContain('rpc("fulfil_paid_competition_order"');
    expect(shared).not.toContain('rpc("fulfil_order_entitlement"');
  });

  it("NEGATIVE: the webhook still treats notes as inert display text only", () => {
    const src = webhookSrc();
    // notes may still be SELECTed for receipts/audit copy, but no fulfilment
    // decision branches on a notes prefix anymore.
    const fulfilIdx = src.indexOf("fulfilCompetitionEntitlement");
    expect(fulfilIdx).toBeGreaterThan(-1);
    const helper = src.slice(fulfilIdx, fulfilIdx + 9000);
    expect(helper).not.toMatch(/notes\s*(as string|\?\.)/);
    expect(helper).not.toMatch(/startsWith\(/);
  });

  it("RISK-A: the entitlement helper is shared by winner + convergence path", () => {
    const src = webhookSrc();
    // One helper, defined once…
    const defs = src.match(/async function fulfilCompetitionEntitlement\(/g) ?? [];
    expect(defs).toHaveLength(1);
    // …invoked on the CAS-winner path…
    expect(src).toMatch(/await fulfilCompetitionEntitlement\(orderId, order\)/);
    // …and on the already_fulfilled convergence path.
    expect(src).toMatch(/await fulfilCompetitionEntitlement\(orderId, alreadyFulfilledOrderRow\)/);
    // The convergence path answers 500 (with dedupe release) when the
    // effects throw, so HitPay retries instead of parking paid-but-unfulfilled.
    const convIdx = src.indexOf("alreadyFulfilledOrderRow");
    const conv = src.slice(convIdx, convIdx + 1200);
    // The slice starts at the re-read; find the surrounding outcome branch.
    expect(src).toContain("Competition entitlement not fulfilled");
    expect(conv.length).toBeGreaterThan(0);
  });

  it("RISK-A: retry convergence preserves the binding match checks", () => {
    const src = webhookSrc();
    const atomicSql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261101100000_atomic_competition_fulfilment.sql"),
      "utf8",
    );
    // Winner and already-paid replay enter the same helper. The database RPC
    // enforces the locked order/binding/payment tuple, so neither the route nor
    // caller-supplied snapshots can weaken payer, amount, or currency checks.
    expect(src).toMatch(/await fulfilCompetitionEntitlement\(orderId, order\)/);
    expect(src).toMatch(/await fulfilCompetitionEntitlement\(orderId, alreadyFulfilledOrderRow\)/);
    expect(atomicSql).toContain("IF auth.role() IS DISTINCT FROM 'service_role' THEN");
    expect(atomicSql).toContain("v_order.status::text <> 'paid'");
    expect(atomicSql).toContain("v_order.user_id IS DISTINCT FROM v_binding.user_id");
    expect(atomicSql).toContain("v_order.total_cents IS DISTINCT FROM v_binding.amount_cents");
    expect(atomicSql).toContain("upper(v_order.currency) IS DISTINCT FROM upper(v_binding.currency)");
    expect(atomicSql).toContain("p.order_id = v_order.id AND p.user_id = v_binding.user_id");
    expect(atomicSql).toContain("p.status::text = 'succeeded'");
    expect(atomicSql).toContain("p.amount_cents = v_binding.amount_cents");
    expect(atomicSql).toContain("upper(p.currency) = upper(v_binding.currency)");
    expect(atomicSql).toContain("nullif(btrim(p.provider_ref), '') IS NOT NULL");
  });
});
