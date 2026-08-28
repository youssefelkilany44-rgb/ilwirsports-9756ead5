import { describe, expect, it } from "vitest";
import { LOCALES, pluralCategory, translate, translationCoverage } from "@/lib/i18n";

/**
 * The Clubs directory rendered "1 MEMBERS" on every single-member club, because
 * the dictionaries are flat key -> string and the message was one literal with a
 * {count} hole. Plural variants are now sibling keys and `translate` selects
 * between them with Intl.PluralRules, so no call site had to change.
 */
describe("plural message selection", () => {
  it("stops rendering the literal '1 members' in English", () => {
    expect(translate("en", "clubs.count.members", { count: 1 })).toBe("1 member");
    expect(translate("en", "clubs.count.members", { count: 2 })).toBe("2 members");
    // English has no CLDR "zero" category -- 0 selects "other". The zero
    // entries exist for Arabic, which does use it, and for key parity.
    expect(translate("en", "clubs.count.members", { count: 0 })).toBe("0 members");
    expect(translate("ar", "clubs.count.members", { count: 0 })).not.toContain("0");
  });

  it("uses Arabic's dual and few forms, not an English one/other split", () => {
    // Arabic selects: 0 zero, 1 one, 2 two, 3-10 few, 11-99 many, 100+ other.
    expect(pluralCategory("ar", 2)).toBe("two");
    expect(pluralCategory("ar", 5)).toBe("few");
    expect(pluralCategory("ar", 15)).toBe("many");
    const dual = translate("ar", "clubs.count.members", { count: 2 });
    const few = translate("ar", "clubs.count.members", { count: 5 });
    expect(dual).not.toBe(few);
    expect(few).toContain("5");
  });

  it("keeps Malay unmarked, since Malay does not inflect for number", () => {
    expect(translate("ms", "clubs.count.members", { count: 1 })).toBe("1 ahli");
    expect(translate("ms", "clubs.count.members", { count: 9 })).toBe("9 ahli");
  });

  it("resolves a plural form in every locale rather than falling through to the key", () => {
    for (const locale of LOCALES) {
      for (const count of [0, 1, 2, 3, 11, 100]) {
        const out = translate(locale, "clubs.count.members", { count });
        expect(out, `${locale} @ ${count}`).not.toContain("clubs.count.members");
        expect(out.trim(), `${locale} @ ${count}`).not.toBe("");
      }
    }
  });

  it("leaves messages without plural variants exactly as they were", () => {
    // clubs.count.listed has no .one/.other siblings, so it must still
    // interpolate the flat string.
    expect(translate("en", "clubs.count.listed", { count: 1 })).toBe("1 listed");
    expect(translate("en", "clubs.count.listed", { count: 7 })).toBe("7 listed");
  });

  it("ignores a non-numeric or non-finite count", () => {
    expect(translate("en", "clubs.count.members", { count: "many" })).toContain("many");
    expect(() => translate("en", "clubs.count.members", { count: NaN })).not.toThrow();
  });

  it("keeps every locale dictionary complete after adding the variants", () => {
    for (const locale of LOCALES) {
      expect(translationCoverage(locale).missing, locale).toEqual([]);
    }
  });
});
