import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  LOCALES,
  LOCALE_META,
  getLocaleDocumentAttributes,
  inferLocale,
  translate,
  translationCoverage,
} from "@/lib/i18n";
import {
  REGION_DISPLAY_CURRENCY,
  formatIndicativeCurrencyFromMyr,
} from "@/components/store/DeliveryCountrySelect";
import {
  HITPAY_SUPPORTED_CURRENCIES,
  formatIndicativeCurrencyCodeFromMyr,
} from "@/components/store/DigitalCurrencySelect";

const ROOT = join(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("R168 Omnibus Launch-Readiness Regression Guards", () => {
  it("R167e blockers: StoreMerchantNav auth gate, strict review photo URL, mandatory test_event_code, live-only CAPI, and member attribution", () => {
    const nav = read("src/components/admin/StoreMerchantNav.tsx");
    expect(nav).toContain("authConfirmed");
    expect(nav).toContain("permissions.data?.perms?.view === true");

    const reviews = read("src/lib/store-reviews.functions.ts");
    expect(reviews).toContain("new URL(");
    expect(reviews).toContain("/storage/v1/object/public/store-assets/review-photos/");

    const ads = read("src/lib/ad-tracking-settings.functions.ts");
    expect(ads).toMatch(/test_event_code[\s\S]*\.min\(2,/);

    const webhook = read("src/routes/api.public.webhooks.hitpay.ts");
    expect(webhook).toContain('=== "live"');

    const checkout = read("src/components/store/Checkout.tsx");
    expect(checkout).toContain("readStoredCommerceAttribution()");
    expect(checkout).toContain("attachOrderAttribution");
  });

  it("Tracks 1–3: /cart defers shipping, DeliveryCountrySelect & MYR-only DuitNow guard, LuxuryMediaThumb, and cross-currency MYR promos", () => {
    const cart = read("src/components/store/Cart.tsx");
    expect(cart).toContain("hideShipping");
    expect(cart).toContain("LuxuryMediaThumb");
    expect(cart).not.toContain("<FreeShipBar");

    const summary = read("src/components/store/CommerceQuoteSummary.tsx");
    expect(summary).toContain("cart.shippingCalculatedAtCheckout");
    expect(summary).toContain("formatIndicativeCurrencyFromMyr");
    expect(summary).toContain("formatIndicativeCurrencyCodeFromMyr");

    expect(HITPAY_SUPPORTED_CURRENCIES.length).toBeGreaterThanOrEqual(134);
    expect(HITPAY_SUPPORTED_CURRENCIES[0].code).toBe("MYR");
    expect(formatIndicativeCurrencyCodeFromMyr(10000, "MYR")).toBeNull();
    expect(formatIndicativeCurrencyCodeFromMyr(10000, "USD")?.currency).toBe("USD");
    expect(formatIndicativeCurrencyCodeFromMyr(10000, "SGD")?.currency).toBe("SGD");

    const branding = read("src/components/store/PaymentProviderBranding.tsx");
    expect(branding).toContain("PayNow QR");
    expect(branding).toContain("payment-badge-upi");
    expect(branding).not.toContain("Apple Pay");
    expect(branding).not.toContain("MayBank");
    expect(branding).not.toContain("Atome");
    expect(branding).not.toContain("WeChat");
    expect(branding).not.toContain("Alipay");

    for (const loc of ["ar", "tr", "fr", "zh", "ms", "id", "ur"] as const) {
      expect(translate(loc, "checkout.digitalCurrency")).not.toBe("Payment currency");
      expect(translate(loc, "cart.shippingCalculatedAtCheckout")).not.toBe("Calculated at checkout");
      expect(translate(loc, "checkout.hitpayBrandingNote")).not.toBe(
        "Payment options are confirmed at secure checkout by",
      );
    }

    expect(REGION_DISPLAY_CURRENCY.MY).toBe("MYR");
    expect(REGION_DISPLAY_CURRENCY.SG).toBe("SGD");
    expect(REGION_DISPLAY_CURRENCY.BN).toBe("BND");
    expect(REGION_DISPLAY_CURRENCY.INTL).toBe("USD");
    expect(formatIndicativeCurrencyFromMyr(10000, "Malaysia")).toBeNull();
    expect(formatIndicativeCurrencyFromMyr(10000, "Singapore")?.currency).toBe("SGD");

    const checkout = read("src/components/store/Checkout.tsx");
    expect(checkout).toContain("DeliveryCountrySelect");
    expect(checkout).toContain("duitNowEligible");

    const guestCheckout = read("src/routes/checkout.guest.tsx");
    expect(guestCheckout).toContain("DeliveryCountrySelect");
    expect(guestCheckout).toContain("DigitalCurrencySelect");
    expect(guestCheckout).toContain("selectedCurrency={digitalOnly ? digitalCurrency");

    const guestManual = read("src/components/store/GuestManualPaymentPanel.tsx");
    expect(guestManual).toContain("duitNowEligible");

    const orders = read("src/lib/orders.functions.ts");
    expect(orders).toContain('codeCurrency !== "MYR"');
  });

  it("Track 4: 8 locales including zh-Hans Simplified Chinese, zero missing keys, non-clobber LocaleStoreProvider, Turkish İ & RTL BackButton", () => {
    expect(LOCALES).toContain("zh");
    expect(LOCALES.length).toBe(8);
    expect(LOCALE_META.zh.native).toBe("中文（简体）");
    expect(getLocaleDocumentAttributes("zh")).toEqual({ lang: "zh-Hans", dir: "ltr" });
    expect(inferLocale({ navigatorLanguage: "zh-CN" })).toBe("zh");
    expect(translate("zh", "nav.store")).toBe("商店");
    expect(translationCoverage("zh").missing).toEqual([]);

    const i18nSrc = read("src/lib/i18n.tsx");
    expect(i18nSrc).toContain("hydratedRef");

    const langSettings = read("src/components/settings/LanguageSettings.tsx");
    expect(langSettings).toContain('lang="en"');
    expect(langSettings).toContain("notranslate");

    const backBtn = read("src/components/navigation/BackButton.tsx");
    expect(backBtn).toContain("rtl:rotate-180");

    const styles = read("src/styles.css");
    expect(styles).toContain(":lang(zh-Hans)");
  });

  it("Tracks 5–6: Light Mode contrast fixes, IlwirLuxuryMap CSS/anchors/sport-pin/You-beacon/rAF cleanup, VenueLiveMapCard zoom fix, and MapLibreDiscoveryMap watchdog cleanup", () => {
    const luxuryMap = read("src/components/map/IlwirLuxuryMap.tsx");
    expect(luxuryMap).toContain('import("maplibre-gl/dist/maplibre-gl.css")');
    expect(luxuryMap).toContain('anchor: "center"');
    expect(luxuryMap).toContain('anchor: "bottom"');
    expect(luxuryMap).toContain('label.textContent = "You"');
    expect(luxuryMap).toContain("cancelAnimationFrame");
    expect(luxuryMap).toContain("handleRecenter");

    const venueMap = read("src/components/sessions/VenueLiveMapCard.tsx");
    expect(venueMap).not.toContain(".leaflet-marker-icon { transition: transform");
    expect(venueMap).not.toContain(".leaflet-marker-icon:hover { transform:");

    const discoveryMap = read("src/components/map/MapLibreDiscoveryMap.tsx");
    expect(discoveryMap).toContain("clearTimeout(loadWatchdog)");

    const prayerCard = read("src/components/sessions/PlayerPrayerCard.tsx");
    expect(prayerCard).toContain("text-indigo-950");

    const sessionMap = read("src/components/sessions/PremiumSessionMap.tsx");
    expect(sessionMap).toContain("Find mosques · Google Maps");

    const migration = read(
      "supabase/migrations/20261203000000_r168_media_slots_and_multicurrency_fx_v1.sql",
    );
    expect(migration).toContain("SET lock_timeout = '8s'");
    expect(migration).not.toMatch(/\bTRUNCATE\b/i);

    const mig169b = read(
      "supabase/migrations/20261203190000_r169b_link_obsidian_package_media_v1.sql",
    );
    expect(mig169b).toContain("SET lock_timeout = '8s'");
    expect(mig169b).toContain("ilwir-obsidian-energy");
    expect(read("src/lib/cart.functions.ts")).toContain("product_packages:package_id(code, title, included_items, campaign_eligible, image_id)");
    expect(read("src/components/layout/BottomNav.tsx")).toContain("normal-case");
    expect(translate("tr", "nav.home")).toBe("Ana");
    expect(translate("fr", "nav.chats")).toBe("Chats");
    expect(translate("tr", "settings.resetAll")).toBe("Tüm ayarları sıfırla");
    expect(read("src/components/settings/ConsentManagementSettings.tsx")).toContain('<p lang="en"');
    expect(read("src/components/orders/OrderStatusTrack.tsx")).toContain('lang="en"');
  });

  it("R170: Global 134-currency settlement, CF-IPCountry priority + crawler guard, seamless LuxuryMediaThumb, transparent crest + badge-96, fast IntroSplash & FX migration", async () => {
    const {
      HITPAY_CHECKOUT_CURRENCIES,
      PHYSICAL_REGION_CURRENCY,
      convertMyrCentsToCurrency,
      formatHitpayPaymentAmount,
      normalizeCentsToMyr,
      resolvePhysicalCurrencyForCountry,
      resolveDigitalCurrencyForCountry,
    } = await import("@/lib/store-currencies");
    const { isSearchCrawlerUserAgent, readCountryOverrideFromSearch, resolveRegion } = await import("@/lib/location");
    const { getStoreAnalyticsMoneyScopeError } = await import("@/lib/store-analytics-revenue");

    expect(HITPAY_CHECKOUT_CURRENCIES.length).toBeGreaterThanOrEqual(134);
    expect(PHYSICAL_REGION_CURRENCY).toEqual({
      MY: "MYR",
      SG: "SGD",
      BN: "BND",
      TH: "THB",
      ID: "IDR",
      INTL: "USD",
    });
    expect(resolvePhysicalCurrencyForCountry("TH")).toBe("THB");
    expect(resolvePhysicalCurrencyForCountry("ID")).toBe("IDR");
    expect(resolvePhysicalCurrencyForCountry("US")).toBe("USD");
    expect(resolveDigitalCurrencyForCountry("SA")).toBe("SAR");
    expect(resolveDigitalCurrencyForCountry("MY")).toBe("MYR");
    expect(formatHitpayPaymentAmount(150000, "JPY")).toBe("1500");
    expect(formatHitpayPaymentAmount(2850, "SGD")).toBe("28.50");
    expect(convertMyrCentsToCurrency(10000, "JPY", 34.2)).toBe(342000);
    expect(normalizeCentsToMyr(2850, "SGD", 0.3)).toBe(9500);

    expect(isSearchCrawlerUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isSearchCrawlerUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe(false);
    expect(readCountryOverrideFromSearch("?country=sg")).toBe("SG");
    expect(readCountryOverrideFromSearch("?country=reset")).toBe("RESET");
    expect(resolveRegion({ ipCountry: "MY" }).country).toBe("MY");

    // Non-MYR live orders with immutable fx_rate_snapshot are valid in RM analytics
    expect(
      getStoreAnalyticsMoneyScopeError(
        [{ id: "o1", status: "paid", total_cents: 2850, created_at: "2026-12-03T00:00:00Z", payment_mode: "live", currency: "SGD", base_currency: "MYR", fx_rate_snapshot: 0.3 }],
        [],
        [],
      ),
    ).toBeNull();
    // Un-snapshotted foreign live orders still fail closed
    expect(
      getStoreAnalyticsMoneyScopeError(
        [{ id: "o2", status: "paid", total_cents: 2850, created_at: "2026-12-03T00:00:00Z", payment_mode: "live", currency: "SGD" }],
        [],
        [],
      ),
    ).toContain("explicit MYR currency");

    // DeliveryCountrySelect has zero unverified Apple Pay strings and includes THB/IDR
    const deliverySelect = read("src/components/store/DeliveryCountrySelect.tsx");
    expect(deliverySelect).not.toContain("Apple Pay");
    expect(deliverySelect).toContain("THB · International Cards");
    expect(deliverySelect).toContain("IDR · International Cards");

    // LuxuryMediaThumb edge-to-edge photo blending + transparent emblem spotlight
    const thumb = read("src/components/store/LuxuryMediaThumb.tsx");
    expect(thumb).toContain("object-cover");
    expect(thumb).toContain("transparent_emblem");

    // IntroSplash unified fast choreography (<= 950ms, no >1s delays)
    const splash = read("src/components/intro/IntroSplash.tsx");
    expect(splash).toContain("const MIN_MS = 850;");
    expect(splash).toContain("const MAX_MS = 950;");
    expect(splash).toContain("/icon-intro.webp");
    expect(splash).not.toMatch(/delay:\s*[123]\.\d/);

    // FCM monochrome badge-96.png + SW version bump
    expect(read("public/firebase-messaging-sw.js")).toContain('badge: "/badge-96.png"');
    expect(read("src/lib/fcm.server.ts")).toContain('badge: "/badge-96.png"');
    expect(existsSync(resolve(process.cwd(), "public/badge-96.png"))).toBe(true);
    expect(existsSync(resolve(process.cwd(), "public/icon-intro.webp"))).toBe(true);

    // R170 forward-only SQL migration invariants
    const mig170 = read("supabase/migrations/20261204000000_r170_multicurrency_checkout_and_analytics_fx_v1.sql");
    expect(mig170).toContain("SET lock_timeout = '8s'");
    expect(mig170).not.toMatch(/\bTRUNCATE\b/i);
    expect(mig170).toContain("IF _fx_rate IS NOT NULL OR COALESCE(UPPER(_currency), 'MYR') <> 'MYR' THEN");
    expect(mig170).toContain("o.base_currency, o.fx_rate_snapshot");
    expect(mig170).toContain("GRANT EXECUTE ON FUNCTION public.store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)");
    // R170b: Guest digital checkout currency parity, 134-currency MCP sales report, zh tabs.*, jsonb _fx_rate & RLS hardening
    const guestSrc = read("src/routes/checkout.guest.tsx");
    expect(guestSrc).toContain('checkout_currency: digitalCurrency !== "MYR" ? digitalCurrency : undefined');
    expect(guestSrc).toContain('? "HitPay · DuitNow" : "HitPay · Cards"');
    expect(read("src/lib/store-sales-snapshot-reconcile.ts")).toContain("HITPAY_CHECKOUT_CURRENCIES");
    expect(read("src/lib/mcp/order-read-contracts.server.ts")).toContain("HITPAY_CHECKOUT_CURRENCIES");
    expect(translate("zh", "tabs.clubs.label")).toBe("俱乐部");

    const mig170b = read("supabase/migrations/20261204010000_r170b_fx_trigger_jsonb_and_rls_hardening_v1.sql");
    expect(mig170b).toContain("_fx_rate jsonb;");
    expect(mig170b).toContain("USING (auth.uid() = user_id)");
    expect(mig170b).not.toMatch(/USING\s*\(\s*true\s*\)/i);

    // R171a: Paid Digital all_digital quote fix, 134-currency brain-finance, zh /store & pillars, RTL PremiumSheet/DuaSheet/SettingsHint, ?country= preselect
    expect(read("src/components/store/Checkout.tsx")).toContain("all_digital === true");
    expect(read("src/components/store/Checkout.tsx")).toContain("readCountryOverrideFromSearch");
    expect(read("src/routes/checkout.guest.tsx")).toContain("readCountryOverrideFromSearch");
    expect(read("src/lib/store-brain-finance.ts")).toContain("HITPAY_CHECKOUT_CURRENCIES");
    expect(translate("zh", "store.title")).toBe("官方商店");
    expect(translate("zh", "store.dropTitle")).toBe("最新发售");
    expect(translate("zh", "store.pdp.pillar.iman")).toBe("信仰");
    expect(translate("ar", "store.pdp.pillar.leadership")).toBe("القيادة");
    expect(read("src/components/ui/ilwir/PremiumSheet.tsx")).toContain("end-3 top-3");
    expect(read("src/components/ui/ilwir/PremiumSheet.tsx")).toContain("pe-14");
    expect(read("src/components/deen/DuaSheet.tsx")).toContain("h-11 w-11");
    expect(read("src/components/profile/SettingsHint.tsx")).toContain("end-0 top-12");
    expect(read("src/components/settings/LanguageSettings.tsx")).toContain('id="language-settings"');
  });
});
