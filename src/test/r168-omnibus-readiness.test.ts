import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
});
