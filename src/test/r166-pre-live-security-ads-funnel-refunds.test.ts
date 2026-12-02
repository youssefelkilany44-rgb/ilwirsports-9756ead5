import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { sanitizeCommerceAttribution } from "@/lib/commerce-attribution";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R166 — Pre-Live Security, Vault Ads UI, Guest Funnel, Analytics & Refund Appeals", () => {
  it("SQL Migration 20261202040000: adds regex-checked pixel IDs, Vault ad secret RPCs (service_role-only), and SVG-free storage bucket hardening", () => {
    const sql = read("supabase/migrations/20261202040000_r166_ad_vault_storage_hardening_and_refund_appeals_v1.sql");
    expect(sql).toContain("SET lock_timeout = '8s'");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS meta_pixel_id text");
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS tiktok_pixel_id text");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.ad_secret_meta");
    expect(sql).toContain("public.admin_set_ad_conversion_secret_v1");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.admin_set_ad_conversion_secret_v1(text, text, uuid) TO service_role");
    expect(sql).toContain("public.ad_runtime_conversion_credentials_v1");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.ad_runtime_conversion_credentials_v1() TO service_role");
    expect(sql).toContain("UPDATE storage.buckets");
    expect(sql).not.toContain("image/svg+xml");
  });

  it("P0 HitPay Webhook Fixes: real membership_provider_subscriptions columns + dedupe before write + paid order CAPI with catalogVariantItemId", () => {
    const wh = read("src/routes/api.public.webhooks.hitpay.ts");
    expect(wh).not.toContain("provider_subscription_id");
    expect(wh).not.toContain("cancelled_at");
    expect(wh).not.toContain("customer_email");
    expect(wh).not.toContain("shipping_email");
    expect(wh).not.toContain("customer_phone");
    expect(wh).toContain('eq("recurring_billing_id", recurringBillingId)');
    expect(wh).toContain("catalogVariantItemId");
    expect(wh).toContain('select("shipping_phone, attribution")');
  });

  it("P1 CAPI Security & Consent Parity: Bearer header (no ?access_token=), Vault credentials, TikTok consent gate, and zero-GA4 on /deen", () => {
    const capi = read("src/lib/commerce-capi.server.ts");
    expect(capi).toContain("Authorization: `Bearer ${cfg.metaToken}`");
    expect(capi).not.toContain("?access_token=");
    expect(capi).toContain("ad_runtime_conversion_credentials_v1");

    const tt = read("src/components/ads/TikTokPixelLoader.tsx");
    expect(tt).toContain('getAdsConsent() !== "granted"');
    expect(tt).toContain("getPublicAdPixels");

    const shell = read("src/components/root/RootShell.tsx");
    expect(shell).toContain("!isWorshipContext(pathname)");

    const root = read("src/routes/__root.tsx");
    expect(root).not.toContain("gtag('config', 'G-275K6EML37')");
    expect(root).toContain("captureCommerceAttribution");
  });

  it("P1 Security Hardening: seo-dispatch GET auth guard + no tokenScopes + Cache-Control: private, no-store on PII ServerFns", () => {
    const seo = read("src/routes/api/public/seo-dispatch.ts");
    expect(seo).toContain("assertAdmin");
    expect(seo).toContain("status: 401");
    expect(seo).not.toContain("x-oauth-scopes");

    const guest = read("src/lib/guest-checkout.functions.ts");
    expect(guest).toContain('setResponseHeader("Cache-Control", "private, no-store")');

    const orders = read("src/lib/orders.functions.ts");
    expect(orders).toContain('setResponseHeader("Cache-Control", "private, no-store")');
  });

  it("Admin Settings, Connectors, Manual Approval CAPI & Store Analytics: real Vault status, rail split, WhatsApp/DuitNow clicks, and UTM ROI", () => {
    const settings = read("src/routes/admin.store.settings.tsx");
    expect(settings).toContain("<AdTrackingSettingsPanel />");

    const connectors = read("src/lib/admin-connectors.functions.ts");
    expect(connectors).toContain("resolveAdConversionConfig");
    expect(connectors).not.toContain("tiktokPixel: evidence(false");

    const manual = read("src/lib/admin-payment-status.server.ts");
    expect(manual).toContain("dispatchServerPurchaseConversions");
    expect(manual).toContain("fulfilOrderCompetitionEntitlement");

    const analyticsFn = read("src/lib/store-admin.functions.ts");
    expect(analyticsFn).toContain("store_whatsapp_click");
    expect(analyticsFn).toContain("rail_split");
    expect(analyticsFn).toContain("utm_attribution");
  });

  it("Guest Funnel, Attribution Sanitizer, Cart Mixed-Rail Pre-Check, Refund Appeals & MCP Principal", () => {
    const attr = sanitizeCommerceAttribution({
      utm_source: "meta",
      utm_campaign: "ramadan_drop",
      fbclid: "IwAR123",
      utm_term: "leak@example.com",
    });
    expect(attr).toEqual({ utm_source: "meta", utm_campaign: "ramadan_drop", fbclid: "IwAR123" });

    const cart = read("src/components/store/Cart.tsx");
    expect(cart).toContain("cart-mixed-rail-conflict");

    const guestCheckout = read("src/routes/checkout.guest.tsx");
    expect(guestCheckout).toContain("trackBeginCheckout");
    expect(guestCheckout).toContain("QUOTE_LINE_NEEDS_CONFIGURATION");
    expect(guestCheckout).toContain("attachOrderAttribution");

    const actions = read("src/components/orders/OrderActions.tsx");
    expect(actions).toContain("OrderRefundAppealModal");

    const success = read("src/routes/checkout.success.tsx");
    expect(success).toContain("GuestReceiptHelpCard");

    const appeal = read("src/lib/store-refund-appeal.functions.ts");
    expect(appeal).toContain("refund_requested");
    expect(appeal).not.toMatch(/import.*refund-order/);

    const principal = read("src/lib/mcp/domains/principal.server.ts");
    expect(principal).toContain("get_mcp_principal");
    expect(principal).toContain("(fast as any).roles");

    // R166b regressions: hoisted hook above early returns, portal modal + cleanRef,
    // real product_entitlements/delivery_method/store_audit_log columns, SPA /deen GA4 teardown
    const guestIdx = guestCheckout.indexOf("guestBeginTrackedRef");
    const recoveryReturnIdx = guestCheckout.indexOf("if(!orderAttempt&&!pay&&recovery.held)return");
    expect(guestIdx).toBeGreaterThan(-1);
    expect(guestIdx).toBeLessThan(recoveryReturnIdx);

    const modal = read("src/components/orders/OrderRefundAppealModal.tsx");
    expect(modal).toContain("createPortal(");
    expect(modal).toContain('orderRef.replace(/^#+/, "")');

    expect(appeal).toContain("product_entitlements");
    expect(appeal).toContain("delivery_method");
    expect(appeal).toContain('entity: "order"');
    expect(appeal).not.toContain("entity_type");

    const root = read("src/routes/__root.tsx");
    expect(root).toContain("ga-disable-G-275K6EML37");

    const payDebug = read("src/lib/payment-debug.functions.ts");
    expect(payDebug).toContain('setResponseHeader("Cache-Control", "private, no-store")');
  });
});
