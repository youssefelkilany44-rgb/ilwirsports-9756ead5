import { describe, expect, it } from "vitest";
import { LOCALES, translate } from "@/lib/i18n";

describe("Store i18n completeness sweep", () => {
  const representativeKeys = [
    "store.boost.expired",
    "store.boost.timeLeft",
    "store.cart.item",
    "store.cart.decreaseQuantity",
    "store.cart.increaseQuantity",
    "store.cart.rewardActiveBanner",
    "store.cart.freeElite",
    "store.cart.bundleDiscount",
    "store.cart.welcomeDiscount",
    "store.cart.volumeSavings",
    "store.cart.memberPrice",
    "store.cart.tierMemberDiscount",
    "store.cart.freeShippingUnlocked",
    "store.cart.addMoreForFreeShip",
    "store.cart.barakahGift",
    "store.cart.freeGiftWithPurchase",
    "store.cart.amountToGo",
    "store.checkout.rewardAppliedSandbox",
    "store.checkout.rewardApplied",
    "store.checkout.duitNowWhatsAppMsg",
    "store.pdp.edition",
  ] as const;

  it("ensures all store sweep keys exist and are non-empty across all 7 locales", () => {
    for (const locale of LOCALES) {
      for (const key of representativeKeys) {
        const val = translate(locale, key);
        expect(val, `${key} in ${locale}`).toBeDefined();
        expect(val.trim().length, `${key} in ${locale} should not be empty`).toBeGreaterThan(0);
        expect(val, `${key} should not return key itself`).not.toBe(key);
      }
    }
  });

  it("interpolates parameters accurately across all locales", () => {
    for (const locale of LOCALES) {
      const boostTime = translate(locale, "store.boost.timeLeft", { time: "2h 30m" });
      expect(boostTime).toContain("2h 30m");

      const decQty = translate(locale, "store.cart.decreaseQuantity", { item: "Pro Jersey" });
      expect(decQty).toContain("Pro Jersey");

      const incQty = translate(locale, "store.cart.increaseQuantity", { item: "Pro Jersey" });
      expect(incQty).toContain("Pro Jersey");

      const rewardMsg = translate(locale, "store.cart.rewardActiveBanner", {
        level: 3,
        percent: 15,
        code: "ELITE15",
      });
      expect(rewardMsg).toContain("3");
      expect(rewardMsg).toContain("15");
      expect(rewardMsg).toContain("ELITE15");

      const tierDiscount = translate(locale, "store.cart.tierMemberDiscount", {
        tier: "Gold",
        percent: 10,
      });
      expect(tierDiscount).toContain("Gold");
      expect(tierDiscount).toContain("10");

      const freeShipMore = translate(locale, "store.cart.addMoreForFreeShip", { amount: "RM 25.00" });
      expect(freeShipMore).toContain("RM 25.00");

      const toGo = translate(locale, "store.cart.amountToGo", { amount: "RM 50.00" });
      expect(toGo).toContain("RM 50.00");

      const whatsappMsg = translate(locale, "store.checkout.duitNowWhatsAppMsg", {
        orderId: "ORD12345",
        amount: "RM 120.00",
      });
      expect(whatsappMsg).toContain("ORD12345");
      expect(whatsappMsg).toContain("RM 120.00");
    }
  });

  it("verifies Arabic and Urdu translations maintain RTL correctness", () => {
    expect(translate("ar", "store.pdp.edition")).toBe("إصدار ILWIR");
    expect(translate("ur", "store.pdp.edition")).toBe("ILWIR ایڈیشن");
    expect(translate("ar", "store.cart.memberPrice")).toBe("سعر الأعضاء");
    expect(translate("ur", "store.cart.memberPrice")).toBe("ممبر کی قیمت");
  });
});
