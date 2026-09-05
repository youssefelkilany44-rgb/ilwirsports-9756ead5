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

  it("translates team wizard labels (registerTeam, registeringTeam) into English correctly", () => {
    expect(translate("en", "wizard.registerTeam")).toBe("Register Team");
    expect(translate("en", "wizard.registeringTeam")).toBe("Registering Team...");
  });

  it("translates team wizard labels into Arabic correctly", () => {
    expect(translate("ar", "wizard.registerTeam")).toBe("تسجيل الفريق");
    expect(translate("ar", "wizard.registeringTeam")).toBe("جارٍ تسجيل الفريق...");
  });

  it("NEGATIVE CONTROL (team wizard): with locale 'ar', none of 'Register Team', 'Registering' appear", () => {
    const arRegister = translate("ar", "wizard.registerTeam");
    const arRegistering = translate("ar", "wizard.registeringTeam");

    expect(arRegister).not.toContain("Register");
    expect(arRegistering).not.toContain("Register");
    expect(arRegister).toBe("تسجيل الفريق");
    expect(arRegistering).toBe("جارٍ تسجيل الفريق...");
  });

  it("translates across all supported locales (ms, fr, tr, ur, id)", () => {
    expect(translate("ms", "wizard.back")).toBe("Kembali");
    expect(translate("ms", "wizard.registerTeam")).toBe("Daftar Pasukan");
    expect(translate("fr", "wizard.continue")).toBe("Continuer");
    expect(translate("fr", "wizard.registerTeam")).toBe("Inscrire l'équipe");
    expect(translate("tr", "wizard.foundClub")).toBe("Kulüp Kur");
    expect(translate("tr", "wizard.registerTeam")).toBe("Takımı Kaydet");
    expect(translate("ur", "wizard.back")).toBe("واپس");
    expect(translate("ur", "wizard.registerTeam")).toBe("ٹیم رجسٹر کریں");
    expect(translate("id", "wizard.continue")).toBe("Lanjutkan");
    expect(translate("id", "wizard.registerTeam")).toBe("Daftar Tim");
  });
});
