import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { isCommerceConversionRoute, isWorshipContext } from "@/lib/worship-privacy";
import { validateShareCaption } from "@/lib/player-share.functions";
import { path as routePath } from "@/lib/routes";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R165 — Memberships Live Blockers, Meta/TikTok Ads & Feeds, QR Contrast, Poster AI Guardrail & Invites", () => {
  it("Memberships P0: selects recurring_billing_id in getMyMembershipDetail and labels lower tier Downgrade", () => {
    const adminFn = read("src/lib/membership-admin.functions.ts");
    expect(adminFn).toContain("recurring_billing_id");

    const membership = read("src/routes/membership.tsx");
    expect(membership).toContain('isLower ? "Downgrade" : d.cta');
  });

  it("Ads Attribution & Feeds: keeps /checkout/success pixel alive while keeping /deen 100% tracker-free, adds TikTok ttq + eventID + ?variant= & identifier_exists", () => {
    expect(isCommerceConversionRoute("/checkout/success")).toBe(true);
    expect(isCommerceConversionRoute("/product/ilwir-obsidian-energy")).toBe(true);
    expect(isCommerceConversionRoute("/deen")).toBe(false);
    expect(isCommerceConversionRoute("/admin/orders")).toBe(false);
    expect(isWorshipContext("/deen")).toBe(true);

    const rootTsx = read("src/routes/__root.tsx");
    expect(rootTsx).toContain("isCommerceConversionRoute(pathname)");

    const events = read("src/lib/commerce-events.ts");
    expect(events).toContain("CompletePayment");
    expect(events).toContain("eventID: eventId");
    expect(events).toContain("w.ttq?.track");

    const feed = read("src/lib/store-feed.server.ts");
    expect(feed).toContain("`${link}?variant=${encodeURIComponent(v.id)}`");
    expect(feed).toContain('"identifier_exists"');
  });

  it("Unified Invites & Referral Preservation: path.invite preserves case and join.$slug preserves ?r=", () => {
    expect(routePath.invite("Gyycf_d_GX")).toBe("/invite/Gyycf_d_GX");

    const joinSlug = read("src/routes/join.$slug.tsx");
    expect(joinSlug).toContain('new URLSearchParams(window.location.search).get("r")');
    expect(joinSlug).toContain("...(refToken ? { r: refToken } : {})");
  });

  it("QR Contrast & Branded QR Flat Route: InviteQrTile uses solid white card + margin 3, and sessions_.$sessionId.qr.tsx exists cleanly", () => {
    const tile = read("src/components/sessions/InviteQrTile.tsx");
    expect(tile).toContain('light: "#FFFFFF"');
    expect(tile).toContain("margin: 3");
    expect(tile).toContain("bg-white");

    expect(fs.existsSync(path.join(ROOT, "src/routes/sessions_.$sessionId.qr.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "src/routes/sessions.$sessionId.qr.tsx"))).toBe(false);
  });

  it("Poster AI Caption Guardrail: rejects markdown bleed, apparel nouns, dangling words, and scarcity hallucinations", () => {
    expect(validateShareCaption('Calm power, recruitment energy":** * "Summon the', 21)).toBeNull();
    expect(validateShareCaption("Only three shirts remain Khyou step forward", 21)).toBeNull();
    expect(validateShareCaption("Only 3 spots remain tonight", 21)).toBeNull();
    expect(validateShareCaption("Summon the", 21)).toBeNull();
    expect(validateShareCaption("Bring your energy to the pitch", 21)).toBe("Bring your energy to the pitch");
    expect(validateShareCaption("Only 3 spots left tonight", 3)).toBe("Only 3 spots left tonight");

    const sheet = read("src/components/sessions/PlayerShareSheet.tsx");
    expect(sheet).toContain("lastSpotsBlocked");
    expect(sheet).toContain('args.spotsLeft === null ? "FINAL SPOTS."');
  });

  it("R165b Live-Switch & Ads Readiness: TikTok CSV 21/21 parity, mode-aligned membership detail, TikTokPixelLoader, Server CAPI, HitPay cancel webhook, and 20261202030000 migration", () => {
    const feed = read("src/lib/store-feed.server.ts");
    expect(feed).toContain('it.identifierExists === false || (!it.gtin && !it.mpn) ? "no" : "yes"');

    const adminFn = read("src/lib/membership-admin.functions.ts");
    expect(adminFn).toContain("resolveHitpayCurrentMode");
    expect(adminFn).toContain("payment_mode");

    const rootTsx = read("src/routes/__root.tsx");
    expect(rootTsx).toContain("<TikTokPixelLoader />");
    expect(fs.existsSync(path.join(ROOT, "src/components/ads/TikTokPixelLoader.tsx"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, "src/lib/commerce-capi.server.ts"))).toBe(true);

    const webhook = read("src/routes/api.public.webhooks.hitpay.ts");
    expect(webhook).toContain("dispatchServerPurchaseConversions");
    expect(webhook).toContain("lifecycle_action");

    const mig = read("supabase/migrations/20261202030000_r165b_orders_attribution_and_mcp_principal_v1.sql");
    expect(mig).toContain("ADD COLUMN IF NOT EXISTS attribution jsonb");
    expect(mig).toContain("public.get_mcp_principal");
    expect(mig).toContain("GRANT EXECUTE ON FUNCTION public.get_mcp_principal(uuid) TO service_role");
  });
});
