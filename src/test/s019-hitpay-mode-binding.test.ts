/* eslint-disable @typescript-eslint/no-explicit-any -- Fluent Supabase + fetch mocks span heterogeneous shapes. */
/**
 * Spec 019 Lane P4 (T407) — HitPay mode binding.
 *
 * Every money call is bound to the environment the record was created in, not
 * the ambient HITPAY_MODE:
 *  - membership cancel uses the stored mode;
 *  - a cancel 404 is success ONLY in the record's own environment;
 *  - a NULL mode is refused (mode_unknown), never guessed;
 *  - club/entry/flex requests carry expiry_date and the orders INSERT carries
 *    the mode (no follow-up update to lose);
 *  - a webhook signed in the other environment is held for reconciliation;
 *  - health reports both environments and flags the shared vars;
 *  - HITPAY_DEBUG output is redacted.
 *
 * fetch is mocked; HitPay is never called. HITPAY_MODE stays sandbox.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SALT = "p4-mode-test-salt";
const INTENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const state = vi.hoisted(() => ({
  intent: {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    payment_mode: "sandbox" as string | null,
    tier: "plus",
    cycle: "monthly",
    user_id: "user-1",
    status: "pending",
  } as Record<string, any>,
  webhookEvents: [] as any[],
  claims: new Set<string>(),
  membershipMode: "sandbox" as string | null,
}));

function query(table: string) {
  const result = {
    data: table === "membership_billing_intents" ? [state.intent] : null,
    error: null,
  };
  const q: any = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: () => q,
    is: () => q,
    in: () => q,
    neq: () => q,
    maybeSingle: async () =>
      table === "memberships"
        ? { data: { payment_mode: state.membershipMode }, error: null }
        : { data: null, error: null },
    single: async () => ({ data: null, error: null }),
    insert: async (row: any) => {
      if (table === "hitpay_webhook_events") {
        const key = `${row?.payment_request_id}:${row?.event_type}`;
        if (state.claims.has(key)) return { error: { code: "23505", message: "duplicate" } };
        state.claims.add(key);
        return { error: null };
      }
      if (table === "webhook_events") state.webhookEvents.push(row);
      return { error: null };
    },
    delete: () => q,
    then: (res: any, rej: any) => Promise.resolve(result).then(res, rej),
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => query(table) },
}));

vi.mock("@/lib/hitpay-idempotency.server", async (orig) => ({
  ...(await (orig as any)()),
  recordHitpayWebhookEvent: async () => ({ duplicate: false }),
  releaseHitpayWebhookEvent: async () => ({ released: true }),
}));

vi.mock("@/lib/hitpay-mode", async (orig) => ({
  ...(await (orig as any)()),
  // The webhook delivery is signed with the LIVE salt while the runtime is
  // sandbox — the exact cutover scenario the mode check exists for.
  resolveWebhookSalts: () => [{ name: "HITPAY_LIVE_SALT", value: SALT }],
  resolveEventWebhookSalts: () => [{ name: "HITPAY_LIVE_SALT", value: SALT }],
  resolveHitpayMode: () => "sandbox",
}));
// C2-05: the webhook and cancel paths resolve through the runtime resolver. The fixtures are the same as the
// hitpay-mode mock above: a sandbox runtime whose webhook verification salt is the LIVE salt.
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayCurrentMode: async () => ({ mode: "sandbox", modeSource: "env" }),
  resolveWebhookSaltCandidates: async () => [{ name: "HITPAY_LIVE_SALT", value: SALT }],
  resolveEventWebhookSaltCandidates: async () => [{ name: "HITPAY_LIVE_SALT", value: SALT }],
  resolveHitpayRuntime: async (opts?: { mode?: "sandbox" | "live" }) => {
    const mode = opts?.mode ?? "sandbox";
    // The live key comes from the env var the test sets, exactly as the env path resolved it before.
    const apiKey = mode === "live" ? (process.env.HITPAY_LIVE_API_KEY ?? "") : "test-only-not-a-key";
    return { mode, apiKey, salt: SALT, modeSource: opts?.mode ? "record" : "env", credentialSource: "env" };
  },
  HitpayNotReadyError: class HitpayNotReadyError extends Error {},
  probeHitpayLiveKey: async () => ({ ok: true }),
  supabaseRuntimeDb: () => ({ rpc: async () => ({ data: null, error: null }) }),
}));

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function signForm(body: Record<string, string>): string {
  const hmac = createHmac("sha256", SALT)
    .update(
      Object.keys(body)
        .sort()
        .map((k) => `${k}${body[k]}`)
        .join(""),
    )
    .digest("hex");
  return new URLSearchParams({ ...body, hmac }).toString();
}

async function sendWebhook(body: Record<string, string>): Promise<Response> {
  const { Route } = await import("@/routes/api.public.webhooks.hitpay");
  const handler = (Route.options as any).server.handlers.POST;
  return handler({
    request: new Request("https://ilwirsports.app/api/public/webhooks/hitpay", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: signForm(body),
    }),
  }) as Promise<Response>;
}

const ENV_KEYS = [
  "HITPAY_MODE",
  "HITPAY_API_KEY",
  "HITPAY_SALT",
  "HITPAY_LIVE_API_KEY",
  "HITPAY_LIVE_SALT",
  "HITPAY_SANDBOX_API_KEY",
  "HITPAY_SANDBOX_SALT",
  "HITPAY_LIVE_WEBHOOK_SALT",
  "HITPAY_SANDBOX_WEBHOOK_SALT",
];
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  process.env.HITPAY_MODE = "sandbox";
  process.env.HITPAY_SANDBOX_API_KEY = "sbx-key-not-a-secret";
  process.env.HITPAY_SANDBOX_SALT = "sbx-salt-not-a-secret";
  process.env.HITPAY_LIVE_API_KEY = "live-key-not-a-secret";
  process.env.HITPAY_LIVE_SALT = "live-salt-not-a-secret";
  state.intent.payment_mode = "sandbox";
  state.membershipMode = "sandbox";
  state.webhookEvents = [];
  state.claims = new Set();
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

describe("T407 · cancel is bound to the record's stored mode", () => {
  it("uses the stored mode's host, not the ambient one", async () => {
    const fetchMock = vi.fn(async (_input: any, _init?: any) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
    // ambient is sandbox; the record says live.
    await expect(hitpayCancelRecurring("sub_1", "live")).resolves.toBe(true);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("https://api.hit-pay.com");
  });

  it("treats a 404 as success only in the record's own environment", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
    // Same environment → the subscription is genuinely gone.
    await expect(hitpayCancelRecurring("sub_1", "sandbox")).resolves.toBe(true);
  });

  it("a 404 from the record's own environment is proof even after a mode switch", async () => {
    // The record says live; the app is sandbox. We asked LIVE (the record's
    // own environment, host + key both derived from it), so its 404 means the
    // subscription is gone there — not a mode_mismatch.
    const fetchMock = vi.fn(async (_input: any, _init?: any) => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
    await expect(hitpayCancelRecurring("sub_1", "live")).resolves.toBe(true);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("https://api.hit-pay.com");
    expect((fetchMock.mock.calls[0]![1] as any).headers["X-BUSINESS-API-KEY"]).toBe("live-key-not-a-secret");
  });

  it("refuses a NULL mode (mode_unknown), never the ambient one", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
    await expect(hitpayCancelRecurring("sub_1", null)).rejects.toThrow(/mode_unknown/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads the mode from the membership row when the caller passes only an id", async () => {
    // The admin and lifecycle cancel paths hold only the recurring id; the
    // function must still bind to the record, never the ambient mode.
    state.membershipMode = "live";
    const fetchMock = vi.fn(async (_input: any, _init?: any) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
    await expect(hitpayCancelRecurring("sub_lookup")).resolves.toBe(true);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("https://api.hit-pay.com");
  });

  it("P1-2: falls back to the intent's mode when the membership row is unstamped (webhook-only activation)", async () => {
    // The customer never reached the return page, so memberships.payment_mode
    // stayed NULL. The intent that created the subscription knows its mode.
    state.membershipMode = null;
    state.intent.payment_mode = "live";
    const fetchMock = vi.fn(async (_input: any, _init?: any) => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { hitpayCancelRecurring, lookupMembershipPaymentMode } = await import("@/lib/membership-billing.functions");
    await expect(lookupMembershipPaymentMode("sub_lookup")).resolves.toBe("live");
    await expect(hitpayCancelRecurring("sub_lookup")).resolves.toBe(true);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("https://api.hit-pay.com");
  });

  it("refuses when neither the membership nor any intent records a mode", async () => {
    state.membershipMode = null;
    state.intent.payment_mode = null;
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { hitpayCancelRecurring } = await import("@/lib/membership-billing.functions");
    await expect(hitpayCancelRecurring("sub_lookup")).rejects.toThrow(/mode_unknown/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("T407 · entry / club / flex bind the mode in the INSERT and send expiry", () => {
  it("entry puts payment_mode in the orders INSERT and expiry in the request", () => {
    const src = read("src/lib/entry-checkout.server.ts");
    expect(src).toContain("payment_mode: mode");
    expect(src).toContain("expiry_date: hitpayExpiryDateFromNow(60)");
    expect(src).not.toContain("stampOrderPaymentMode");
  });

  it("flex does the same", () => {
    const src = read("src/lib/flex-leagues.functions.ts");
    expect(src).toContain("payment_mode: mode");
    expect(src).toContain("expiry_date: hitpayExpiryDateFromNow(60)");
    expect(src).not.toContain("stampOrderPaymentMode");
  });

  it("club fee stamps the mode on create and sends expiry", () => {
    const src = read("src/lib/club-fees.functions.ts");
    expect(src).toContain("payment_mode: mode");
    expect(src).toContain("expiry_date: hitpayExpiryDateFromNow(60)");
    expect(src).toContain("requireStoredHitpayMode(m.payment_mode)");
  });

  it("expiry is capped at 60 minutes and formatted in SGT", async () => {
    const { hitpayExpiryDateFromNow } = await import("@/lib/hitpay-mode");
    const now = new Date("2026-01-01T00:00:00Z");
    expect(hitpayExpiryDateFromNow(30, now)).toBe("2026-01-01 08:30:00");
    expect(hitpayExpiryDateFromNow(90, now)).toBe("2026-01-01 09:00:00");
  });
});

describe("T407 · a webhook signed in the other environment is held", () => {
  it("holds a live-signed membership delivery against a sandbox-stamped intent", async () => {
    state.intent.payment_mode = "sandbox";
    const res = await sendWebhook({
      reference_number: `mem_${INTENT_ID}`,
      payment_request_id: "pr_mode_1",
      status: "completed",
      amount: "50.00",
      currency: "MYR",
    });
    expect(res.status).toBe(200);
    expect(state.webhookEvents.some((r) => r.event_type === "webhook_mode_mismatch")).toBe(true);
    // The intent was never touched: no membership activation happened.
    expect(state.intent.status).toBe("pending");
  });

  it("holds a delivery for an intent with NO recorded mode (never settles blind)", async () => {
    state.intent.payment_mode = null;
    const res = await sendWebhook({
      reference_number: `mem_${INTENT_ID}`,
      payment_request_id: "pr_mode_null",
      status: "completed",
      amount: "50.00",
      currency: "MYR",
    });
    expect(res.status).toBe(200);
    expect(state.webhookEvents.some((r) => String(r.error ?? "").startsWith("mode_unknown"))).toBe(true);
    expect(state.intent.status).toBe("pending");
  });

  it("the webhook stamps memberships.payment_mode from the intent after activation", () => {
    const src = read("src/routes/api.public.webhooks.hitpay.ts");
    const rpc = src.indexOf('rpc("apply_membership_event"');
    const stamp = src.indexOf("stampMembershipPaymentMode(", rpc);
    expect(rpc).toBeGreaterThan(0);
    expect(stamp).toBeGreaterThan(rpc);
  });
});

describe("T407 · health shows both environments and flags shared vars", () => {
  it("reports per-environment presence and the shared-var flag", async () => {
    process.env.HITPAY_API_KEY = "shared-key-not-a-secret";
    process.env.HITPAY_SALT = "shared-salt-not-a-secret";
    const { checkHitpayBootStatus } = await import("@/lib/hitpay-mode");
    const boot = checkHitpayBootStatus(process.env as any);
    expect(boot.mode).toBe("sandbox");
    expect(boot.environments.sandbox.apiKey).toBe(true);
    expect(boot.environments.live.apiKey).toBe(true);
    expect(boot.environments.sandbox.salt).toBe(true);
    expect(boot.environments.live.salt).toBe(true);
    expect(boot.sharedVarsPresent).toBe(true);
    // Booleans only — no value ever appears in the payload.
    expect(JSON.stringify(boot)).not.toContain("not-a-secret");
  });

  it("P1-3: shared vars alone NEVER make live look ready", async () => {
    delete process.env.HITPAY_LIVE_API_KEY;
    delete process.env.HITPAY_LIVE_SALT;
    process.env.HITPAY_API_KEY = "shared-key-not-a-secret";
    process.env.HITPAY_SALT = "shared-salt-not-a-secret";
    const { checkHitpayBootStatus, resolveHitpayCredentials } = await import("@/lib/hitpay-mode");
    const boot = checkHitpayBootStatus(process.env as any);
    // The truth: there is no live key. The shared pair must not stand in.
    expect(boot.environments.live.apiKey).toBe(false);
    expect(boot.environments.live.salt).toBe(false);
    expect(boot.environments.sandbox.apiKey).toBe(true);
    expect(boot.sharedVarsPresent).toBe(true);
    const live = resolveHitpayCredentials("live", process.env as any);
    expect(live.ok).toBe(false);
    expect(live.apiKey).toBe("");
    expect(live.missing.join(" ")).toContain("HITPAY_LIVE_API_KEY");
    // Sandbox keeps the legacy shared fallback.
    delete process.env.HITPAY_SANDBOX_API_KEY;
    delete process.env.HITPAY_SANDBOX_SALT;
    expect(resolveHitpayCredentials("sandbox", process.env as any).ok).toBe(true);
  });

  it("P2: a salt shared by HITPAY_SALT and a mode-specific name is credited to the mode-specific name", async () => {
    // This file mocks resolveWebhookSalts for the handler; test the real one.
    const { resolveWebhookSalts, webhookDeliveryMode } =
      await vi.importActual<typeof import("@/lib/hitpay-mode")>("@/lib/hitpay-mode");
    // Runtime is live; the sandbox salt was also left in the shared var.
    const env = { HITPAY_LIVE_SALT: "live-s", HITPAY_SALT: "sbx-s", HITPAY_SANDBOX_SALT: "sbx-s" };
    const c = resolveWebhookSalts("live", env);
    expect(c.map((x) => x.name)).toEqual(["HITPAY_LIVE_SALT", "HITPAY_SANDBOX_SALT"]);
    const sbx = c.find((x) => x.value === "sbx-s")!;
    // Was recorded as HITPAY_SALT → credited to the CURRENT mode (live).
    expect(webhookDeliveryMode(sbx.name, "live")).toBe("sandbox");
  });

  it("does not flag shared vars when only mode-specific names are set", async () => {
    const { checkHitpayBootStatus } = await import("@/lib/hitpay-mode");
    const boot = checkHitpayBootStatus(process.env as any);
    expect(boot.sharedVarsPresent).toBe(false);
    expect(boot.environments.sandbox.apiKey).toBe(true);
    expect(boot.environments.live.apiKey).toBe(true);
  });
});

describe("T407 · HITPAY_DEBUG output is redacted", () => {
  it("replaces secret-bearing values and clips long strings", async () => {
    const { redactHitpayBody } = await import("@/lib/membership-billing.functions");
    const out = redactHitpayBody({
      name: "ILWIR PLUS",
      api_key: "super-secret-key",
      customer_email: "buyer@example.com",
      nested: { salt: "super-secret-salt", note: "x".repeat(500) },
    }) as any;
    expect(out.name).toBe("ILWIR PLUS");
    expect(out.api_key).toBe("[redacted]");
    expect(out.customer_email).toBe("[redacted]");
    expect(out.nested.salt).toBe("[redacted]");
    expect(String(out.nested.note)).not.toContain("x".repeat(100));
    expect(JSON.stringify(out)).not.toContain("super-secret");
  });
});
