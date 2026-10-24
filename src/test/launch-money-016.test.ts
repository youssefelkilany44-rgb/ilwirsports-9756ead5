/**
 * Spec 016 — launch-money hardening pins.
 *
 * FR-016-01 outbox drain is pinged on every scheduled-campaign cron run.
 * FR-016-02 TrustRow settings failure never reaches the error boundary.
 * FR-016-03 signed-out /checkout offers a guest path, not a dead end.
 * FR-016-04 in-app Flex confirm goes through confirm_flex_match_result (Honours XP).
 * FR-016-05 email 409 run_failed retry flow (behavioural, not just the classifier).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("FR-016-01 transactional outbox drain is always scheduled", () => {
  const src = stripComments(read("src/routes/api.public.hooks.dispatch-scheduled-campaigns.ts"));
  it("does not gate the dispatcher ping on promoted campaigns or FCM", () => {
    expect(src).not.toMatch(/promoted\?\.length \?\? 0\) > 0 &&/);
    expect(src).not.toMatch(/if \(\(promoted[^)]*\)[^{]*serviceAccount\)/);
  });
  it("still pings /api/public/push-dispatch with the cron secret", () => {
    expect(src).toContain("/api/public/push-dispatch");
    expect(src).toContain("authorization: `Bearer ${cronSecret}`");
  });
});

describe("FR-016-02 TrustRow is non-fatal", () => {
  it("opts its query out of the global throwOnError", () => {
    const src = stripComments(read("src/components/store/TrustRow.tsx"));
    expect(src).toMatch(/throwOnError:\s*false/);
  });
});

describe("FR-016-03 signed-out checkout is not a dead end", () => {
  const src = read("src/components/store/Checkout.tsx");
  it("offers a guest route back to the store next to Sign in", () => {
    expect(src).toContain('data-testid="checkout-restricted-guest"');
    expect(src).toContain('t("checkout.restricted.guest")');
  });
  it("has no hard-coded English body copy", () => {
    expect(src).not.toContain("Sign in to complete checkout with your account.");
  });
  it("ships the copy in all 7 locales", () => {
    const i18n = read("src/lib/i18n.tsx");
    for (const key of ["checkout.restricted.body", "checkout.restricted.guest"]) {
      const line = i18n.split("\n").find((l) => l.includes(`"${key}":`));
      expect(line, key).toBeTruthy();
      const arr = JSON.parse(line!.slice(line!.indexOf("[")).replace(/,\s*$/, ""));
      expect(arr).toHaveLength(7);
      for (const s of arr) expect(String(s).trim().length).toBeGreaterThan(0);
    }
  });
});

describe("FR-016-04 Flex confirm awards Honours via the DB authority", () => {
  const fns = read("src/lib/flex-leagues.functions.ts");
  const start = fns.indexOf("export const confirmFlexResult");
  const end = fns.indexOf("export const disputeFlexResult");
  const body = stripComments(fns.slice(start, end));
  it("calls confirm_flex_match_result instead of updating the result row", () => {
    expect(body).toContain('rpc("confirm_flex_match_result"');
    expect(body).toContain("p_confirm: true");
    expect(body).not.toMatch(/from\("flex_match_results"\)\s*\.update/);
  });
  it("keeps the self-confirm guard and the match settle", () => {
    expect(body).toContain('throw new Error("self_confirm_forbidden")');
    expect(body).toContain('from("flex_matches").update({ status: "confirmed" })');
  });
});

// ── FR-016-05 behavioural retry test ────────────────────────────────────────
const sendTemplateEmail = vi.fn();
const inserts: Array<Record<string, unknown>> = [];
vi.mock("@/lib/email-templates/send-email", () => ({
  sendTemplateEmail: (...a: unknown[]) => sendTemplateEmail(...a),
}));
vi.mock("@/lib/email-templates/registry", () => ({
  TEMPLATES: { "order-receipt": { subject: "x" } },
}));
vi.mock("@/lib/email/router", () => ({
  assertRouting: () => undefined,
  fromAddressFor: () => "orders@ilwirsports.app",
  categoryFor: () => "transactional",
}));
vi.mock("@/lib/product-urls", () => ({ isValidProductUrl: () => true }));
vi.mock("@/integrations/supabase/client.server", () => {
  const chain: any = {
    insert: (row: Record<string, unknown>) => {
      inserts.push(row);
      return Promise.resolve({ error: null });
    },
    upsert: (row: Record<string, unknown>) => {
      inserts.push(row);
      return Promise.resolve({ error: null });
    },
  };
  return { supabaseAdmin: { from: () => chain } };
});

describe("FR-016-05 email 409 run_failed retry flow", () => {
  beforeEach(() => {
    sendTemplateEmail.mockReset();
    inserts.length = 0;
  });

  it("retries once with a derived key after 409 run_failed and logs sent", async () => {
    const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
    sendTemplateEmail
      .mockRejectedValueOnce(new Error("409 run_failed: This email send already failed"))
      .mockResolvedValueOnce({ sent: true });
    const r = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: "buyer@example.com",
      idempotencyKey: "order:abc",
    } as never);
    expect(r).toMatchObject({ sent: true });
    expect(sendTemplateEmail).toHaveBeenCalledTimes(2);
    const firstKey = (sendTemplateEmail.mock.calls[0][2] as { idempotencyKey: string }).idempotencyKey;
    const secondKey = (sendTemplateEmail.mock.calls[1][2] as { idempotencyKey: string }).idempotencyKey;
    expect(firstKey).toBe("order:abc");
    expect(secondKey).toMatch(/^order:abc:r[0-9a-z]+$/);
    expect(inserts.some((row) => row.status === "sent")).toBe(true);
    expect(inserts.some((row) => row.status === "failed")).toBe(false);
  });

  it("does not retry other provider errors", async () => {
    const { sendTransactionalEmailServer } = await import("@/lib/email/send.server");
    sendTemplateEmail.mockRejectedValueOnce(new Error("500 internal error"));
    const r = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: "buyer@example.com",
      idempotencyKey: "order:def",
    } as never);
    expect(r).toMatchObject({ sent: false });
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    expect(inserts.some((row) => row.status === "failed")).toBe(true);
  });
});

// ── FR-016-07 per-endpoint event-webhook salt ───────────────────────────────
describe("FR-016-07 dashboard event webhooks verify with the endpoint salt", () => {
  it("tries the per-endpoint salt first, then API-key salts, for the current mode", async () => {
    const { resolveEventWebhookSalts } = await import("@/lib/hitpay-mode");
    const env = {
      HITPAY_SANDBOX_WEBHOOK_SALT: "ep-sbx",
      HITPAY_SANDBOX_SALT: "api-sbx",
      HITPAY_LIVE_SALT: "api-live",
    };
    expect(resolveEventWebhookSalts("sandbox", env).map((c) => c.name)).toEqual([
      "HITPAY_SANDBOX_WEBHOOK_SALT",
      "HITPAY_SANDBOX_SALT",
      "HITPAY_LIVE_SALT",
    ]);
    expect(resolveEventWebhookSalts("live", { HITPAY_LIVE_WEBHOOK_SALT: "ep-live", HITPAY_LIVE_SALT: "api-live" })
      .map((c) => c.name)).toEqual(["HITPAY_LIVE_WEBHOOK_SALT", "HITPAY_LIVE_SALT"]);
  });
  it("de-duplicates an endpoint salt equal to the API salt", async () => {
    const { resolveEventWebhookSalts } = await import("@/lib/hitpay-mode");
    expect(resolveEventWebhookSalts("live", { HITPAY_LIVE_WEBHOOK_SALT: "same", HITPAY_LIVE_SALT: "same" })).toHaveLength(1);
  });
  it("binds endpoint salts to their environment", async () => {
    const { webhookDeliveryMode } = await import("@/lib/hitpay-mode");
    expect(webhookDeliveryMode("HITPAY_LIVE_WEBHOOK_SALT", "sandbox")).toBe("live");
    expect(webhookDeliveryMode("HITPAY_SANDBOX_WEBHOOK_SALT", "live")).toBe("sandbox");
    expect(webhookDeliveryMode("HITPAY_WEBHOOK_SALT", "live")).toBe("live");
  });
  it("never accepts an hmac-field delivery signed by an endpoint-only salt", () => {
    const src = stripComments(read("src/routes/api.public.webhooks.hitpay.ts"));
    // C2-05: the event candidates come from the runtime resolver (Vault first, then the env order).
    expect(src).toContain("resolveEventWebhookSaltCandidates()");
    expect(src).toContain("const isApiKeySalt = apiKeySaltValues.has(candidate.value);");
    expect(src).toContain("if (headerOk || (bodyOk && isApiKeySalt))");
    expect(src).toContain("valid = bodyOk && isApiKeySalt;");
  });
});

// ── FR-016-10/11 store edit-to-live ─────────────────────────────────────────
describe("FR-016-10 a product save reaches the storefront fast", () => {
  it("admin product mutations invalidate the storefront cache", () => {
    const src = read("src/routes/admin.store.products.tsx");
    expect((src.match(/queryKey: \["storefront"\]/g) ?? []).length).toBeGreaterThanOrEqual(6);
  });
  it("storefront queries refetch on mount and focus", () => {
    const src = stripComments(read("src/components/store/useStorefrontData.ts"));
    expect((src.match(/refetchOnMount: true/g) ?? []).length).toBe(3);
    expect(src).not.toContain("refetchOnWindowFocus: false");
  });
  it("the save toast never claims a live product's edit is invisible", () => {
    const src = read("src/routes/admin.store.products/-product-dialog.tsx");
    expect(src).not.toContain('"Draft saved (invisible to shoppers)"');
    expect(src).toContain("changes are live on the store");
  });
});

describe("FR-016-11 Preview no longer confuses the owner", () => {
  it("is gone from both admin navs and the toolbar points at the real store", () => {
    const store = read("src/routes/admin.store.tsx");
    const admin = read("src/routes/admin.tsx");
    expect(store).not.toContain('{ to: "/admin/store/preview", label: "Preview"');
    expect(admin).not.toContain('label: "Store Preview"');
    expect(store).toContain('href="/store"');
    expect(store).not.toContain("Edits stay in DRAFT until you Deploy live");
  });
});

// ── FR-016-21 invite link preview follows host edits ────────────────────────
describe("FR-016-21 /join/<slug> preview reflects the session as it is now", () => {
  it("builds title + Malaysia-time + venue from the fresh preview", async () => {
    const { buildJoinShareText } = await import("@/routes/join.$slug");
    const out = buildJoinShareText({
      title: "Friday Futsal",
      startAt: "2026-10-09T12:30:00Z", // 20:30 in Kuala Lumpur
      venueName: "Arena KL",
      sportName: "Futsal",
    });
    expect(out.title).toContain("Friday Futsal");
    expect(out.description).toMatch(/8:30\s?pm/i);
    expect(out.description).toContain("Arena KL");
  });
  it("falls back to the generic invite copy when the session is gone", async () => {
    const { buildJoinShareText } = await import("@/routes/join.$slug");
    expect(buildJoinShareText(null).title).toContain("invited");
  });
  it("is loader-driven, not static", () => {
    const src = read("src/routes/join.$slug.tsx");
    expect(src).toContain("loader: async ({ params })");
    expect(src).toContain("previewSessionBySlug({ data: { slug: params.slug } })");
    expect(src).toContain('content: share.title');
  });
});
