import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createHmac } from "node:crypto";
import { isAllowedHitpayCheckoutUrl, HITPAY_LIVE_CHECKOUT_HOSTS, HITPAY_SANDBOX_CHECKOUT_HOSTS } from "@/lib/hitpay-hosts";
import { membershipHostedUrl } from "@/lib/membership-checkout-client";
import { strictMembershipSignedMode } from "@/lib/membership-charge.server";
import { mergeHitpayCredentialPresence } from "@/lib/hitpay-runtime.server";
import { merchantOrderPresentationKind } from "@/lib/store/merchant-order-presentation";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { HostSurfaceGuideSlot } from "@/components/host/HostSurfaceGuideSlot";
import { TabGuide } from "@/components/admin/TabGuide";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";

const ROOT = process.cwd();

describe("R162 — Live Membership, Store Checkout, Guide Removal & Admin Orders", () => {
  it("unifies HitPay live & sandbox hosted checkout hosts across server and client", () => {
    for (const host of HITPAY_LIVE_CHECKOUT_HOSTS) {
      const url = `https://${host}/recurring/abc-123`;
      expect(isAllowedHitpayCheckoutUrl(url, "live")).toBe(url);
      expect(membershipHostedUrl(url, "live")).toBe(url);
      expect(isAllowedHitpayCheckoutUrl(url, "sandbox")).toBeNull();
    }
    for (const host of HITPAY_SANDBOX_CHECKOUT_HOSTS) {
      const url = `https://${host}/recurring/abc-123`;
      expect(isAllowedHitpayCheckoutUrl(url, "sandbox")).toBe(url);
      expect(membershipHostedUrl(url, "sandbox")).toBe(url);
      expect(isAllowedHitpayCheckoutUrl(url, "live")).toBeNull();
    }
    expect(isAllowedHitpayCheckoutUrl("http://pay.hit-pay.com/x", "live")).toBeNull();
    expect(isAllowedHitpayCheckoutUrl("https://evil.hit-pay.com/x", "live")).toBeNull();
    expect(isAllowedHitpayCheckoutUrl("https://user:pass@pay.hit-pay.com/x", "live")).toBeNull();
  });

  it("ships forward-only R162 SQL migration with cross-mode isolation, trial fix, 4xx store release & paid_at trigger", () => {
    const sql = fs.readFileSync(
      path.join(ROOT, "supabase/migrations/20261202000000_r162_live_membership_trial_orders_and_realtime_v1.sql"),
      "utf8",
    );
    expect(sql).toContain("claim_membership_checkout_slot_v2");
    expect(sql).toContain("resolve_membership_checkout_slot_v2");
    expect(sql).toContain("bi.payment_mode = p_mode");
    expect(sql).toContain("m.payment_mode='live'");
    expect(sql).toContain("grant_membership_days");
    expect(sql).toContain("ELSE 'manual'");
    expect(sql).toContain("release_store_payment_attempt_on_4xx_v1");
    expect(sql).toContain("trg_orders_stamp_paid_at");
    expect(sql).toContain("TO service_role");
    expect(sql).not.toMatch(/TRUNCATE/i);
  });

  it("removes all rendered Admin & Host Open Guide UI cards while keeping exports safe", () => {
    expect(AdminSurfaceGuide({ routePattern: "/admin" })).toBeNull();
    expect(HostSurfaceGuideSlot({ tab: "roster" })).toBeNull();
    expect(TabGuide({ tab: "payments" })).toBeNull();
    expect(AdminTabGuide({})).toBeNull();
  });

  it("classifies external_link store orders explicitly instead of unclassified", () => {
    expect(
      merchantOrderPresentationKind({
        business_domain: "store_product",
        order_items: [{ product_kind: "external_link", product_kind_verified: true }],
      }),
    ).toBe("external_link");
  });

  it("guards /admin/orders sandbox test orders from live fulfilment progression", () => {
    const ordersSrc = fs.readFileSync(path.join(ROOT, "src/routes/admin.orders.tsx"), "utf8");
    expect(ordersSrc).toContain("const isSandbox = o.payment_mode === \"sandbox\"");
    expect(ordersSrc).toContain("physicalOrder && !isSandbox ? nextOrderAction(o.status) : null");
    expect(ordersSrc).toContain("AdminOrderStatusTrack");
    expect(ordersSrc).toContain("Cancel Test Order");
  });

  it("fixes /admin sidebar Ops collapse, /admin/store/media coverage & removes KPI ms/rows diagnostics", () => {
    const adminSrc = fs.readFileSync(path.join(ROOT, "src/routes/admin.tsx"), "utf8");
    expect(adminSrc).toContain('section.label === "Ops"');
    expect(adminSrc).toContain('"/admin/store/media"');
    expect(adminSrc).toContain("useAdminRealtimeCoordinator()");

    const hubSrc = fs.readFileSync(path.join(ROOT, "src/routes/admin.index.tsx"), "utf8");
    expect(hubSrc).not.toContain("{statByKey[c.key].ms}ms");
    expect(hubSrc).toContain('to: "/admin/store"');
    expect(hubSrc).toContain('to: "/admin/orders"');
  });

  it("recognizes Live & Sandbox Vault webhook salts as endpoint-bound for Membership webhooks while rejecting cross-mode collisions", () => {
    const raw = JSON.stringify({ id: "chg_1", status: "succeeded" });
    const liveSalt = "live_vault_webhook_salt_value_1234567890";
    const sig = createHmac("sha256", liveSalt).update(raw).digest("hex");

    expect(
      strictMembershipSignedMode(raw, sig, [{ mode: "live", value: liveSalt, endpoint: true }]),
    ).toBe("live");
    // Cross-mode collision must still fail closed
    expect(
      strictMembershipSignedMode(raw, sig, [
        { mode: "live", value: liveSalt, endpoint: true },
        { mode: "sandbox", value: liveSalt, endpoint: true },
      ]),
    ).toBeNull();

    const presence = mergeHitpayCredentialPresence(
      "live",
      { live_api_key: { last4: "df80" }, live_salt: { last4: "UkRP" } },
      {},
    );
    expect(presence.environments.live.webhookSalt).toBe(true);
    expect(presence.ready).toBe(true);
  });
});
