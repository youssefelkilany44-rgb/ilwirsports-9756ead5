import { describe, it, expect } from "vitest";
import { translate } from "@/lib/i18n";

describe("T210: Route all four wizard labels through t() with full i18n support", () => {
  const englishKeys = ["wizard.back", "wizard.continue", "wizard.foundClub", "wizard.stepOf"];

  it("translates all four wizard labels into English correctly", () => {
    expect(translate("en", "wizard.back")).toBe("Back");
    expect(translate("en", "wizard.continue")).toBe("Continue");
    expect(translate("en", "wizard.foundClub")).toBe("Found Club");
    expect(translate("en", "wizard.stepOf", { n: 1, total: 3 })).toBe("Step 1 of 3");
  });

  it("translates all four wizard labels into Arabic correctly", () => {
    expect(translate("ar", "wizard.back")).toBe("رجوع");
    expect(translate("ar", "wizard.continue")).toBe("متابعة");
    expect(translate("ar", "wizard.foundClub")).toBe("تأسيس النادي");
    expect(translate("ar", "wizard.stepOf", { n: 1, total: 3 })).toBe("الخطوة 1 من 3");
  });

  it("NEGATIVE CONTROL: with locale 'ar', none of 'Back', 'Continue', 'Found Club', 'Step' appear", () => {
    const arBack = translate("ar", "wizard.back");
    const arContinue = translate("ar", "wizard.continue");
    const arFound = translate("ar", "wizard.foundClub");
    const arStep = translate("ar", "wizard.stepOf", { n: 1, total: 3 });

    // Assert strictly none of the English strings leak into the Arabic rendered labels
    expect(arBack).not.toContain("Back");
    expect(arContinue).not.toContain("Continue");
    expect(arFound).not.toContain("Found Club");
    expect(arStep).not.toContain("Step");

    // Assert exact Arabic translations are present
    expect(arBack).toBe("رجوع");
    expect(arContinue).toBe("متابعة");
    expect(arFound).toBe("تأسيس النادي");
    expect(arStep).toContain("الخطوة");
  });

  it("translates across all supported locales (ms, fr, tr, ur, id)", () => {
    expect(translate("ms", "wizard.back")).toBe("Kembali");
    expect(translate("fr", "wizard.continue")).toBe("Continuer");
    expect(translate("tr", "wizard.foundClub")).toBe("Kulüp Kur");
    expect(translate("ur", "wizard.back")).toBe("واپس");
    expect(translate("id", "wizard.continue")).toBe("Lanjutkan");
  });
});
