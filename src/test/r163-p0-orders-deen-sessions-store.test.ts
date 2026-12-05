import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R163 — P0 /admin/orders hotfix + 13 Browser Comments + Shopify-Parity Store & MCP", () => {
  it("P0 /admin/orders: removes non-existent payments.receipt_url from merchant-orders-query.functions.ts", () => {
    const src = read("src/lib/store/merchant-orders-query.functions.ts");
    expect(src).not.toContain("receipt_url");
    expect(src).toContain("payments(id,provider,status,provider_ref,amount_cents,currency,receipt_status,receipt_confidence)");
  });

  it("Admin shell & UI polish: Ops sidebar defaults collapsed, products table avoids 1440px clip, membership badge no-wrap, cart image fallback", () => {
    const adminShell = read("src/routes/admin.tsx");
    expect(adminShell).toContain('typeof res?.diagnosticsCollapsed === "boolean" ? res.diagnosticsCollapsed : true');

    const products = read("src/routes/admin.store.products.tsx");
    expect(products).toContain("min-w-[920px]");

    const membership = read("src/routes/membership.tsx");
    expect(membership).toContain("whitespace-nowrap");

    const cart = read("src/components/store/Cart.tsx");
    expect(cart).toContain("p?.thumbnail_url");
  });

  it("Pillar A (/deen): SSR loader + Barakah-gated AdhkarSection + PublicDeenView Adhkar & JAKIM tables", () => {
    const deenRoute = read("src/routes/_tabs.deen.tsx");
    expect(deenRoute).toContain("getPublicDeenContent");
    expect(deenRoute).toContain("initialData={publicDeen}");

    const publicDeen = read("src/components/deen/PublicDeenView.tsx");
    expect(publicDeen).toContain("getAdhkarForPeriod");
    expect(publicDeen).toContain("WLY01");
  });

  it("Pillar B (Ask ILWIR + Profile): registers change_profile_photo walkthrough and upgrades Show my profile links", () => {
    const guides = read("src/lib/ask-ilwir/walkthrough-guides.ts");
    expect(guides).toContain('"change_profile_photo"');

    const pill = read("src/components/ask-ilwir/FloatingAskPill.tsx");
    expect(pill).toContain("https://ilwirsports.app/profile");
    expect(pill).toContain("https://ilwirsports.app/settings/account/edit");
    expect(pill).toContain("https://ilwirsports.app/deep/walkthrough/change_profile_photo");
  });

  it("Pillar C (Sessions Light Mode + Series-Safe Split-Halves SQL): fixes PrayerContextPanel light tokens and unlocks per-occurrence recurring Split-Halves with service_role ACL", () => {
    const prayerPanel = read("src/components/sessions/PrayerContextPanel.tsx");
    expect(prayerPanel).toContain("[.light_&]:text-indigo-950");

    const splitEdit = read("src/lib/sessions/split-halves-edit.functions.ts");
    expect(splitEdit).toContain("recurrenceBlocked:false");

    const sql = read("supabase/migrations/20261202010000_r163_series_safe_split_halves_and_rollover_v1.sql");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.update_session_split_halves");
    expect(sql).not.toContain("RAISE EXCEPTION 'SPLIT_HALVES_SERIES_PENDING'");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.update_session_split_halves(uuid,smallint,smallint,jsonb)");
    expect(sql).toContain("TO service_role");
  });

  it("Pillar D (/sessions/new): removes 500ms Next cooldown, adds Quick Schedule presets, and shows HostLimitNudge quota card with 1-by-1 rollover", () => {
    const sessionsNew = read("src/routes/sessions.new.tsx");
    expect(sessionsNew).toContain("Quick schedule");

    const nudge = read("src/components/membership/HostLimitNudge.tsx");
    expect(nudge).toContain("rollover");
  });

  it("Pillar E (Shopify-Parity Storefront & Store MCP): ?variant= URL sync, active-first health filtering, extended store_update_live_product fields", () => {
    const pdp = read("src/components/store/ProductDetail.tsx");
    expect(pdp).toContain('searchParams.get("variant")');
    expect(pdp).toContain('variant: variantId');
    expect(pdp).toContain("resetScroll: false");
    expect(pdp).not.toContain("window.history.replaceState(window.history.state");

    const health = read("src/lib/mcp/tools/store-operations-health.ts");
    expect(health).toContain("include_archived");

    const updateLive = read("src/lib/mcp/tools/store-update-live-product.ts");
    expect(updateLive).toContain("inventory_policy");
    expect(updateLive).toContain("weight_g");
    expect(updateLive).toContain("collection_id");
  });
});
