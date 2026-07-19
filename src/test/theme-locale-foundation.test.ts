import { describe, expect, it } from "vitest";
import { getLocaleDocumentAttributes, LOCALES, translate } from "@/lib/i18n";
import { MAIN_NAV_ITEMS } from "@/lib/main-nav";
import { getThemeDocumentAttributes } from "@/lib/theme-prefs";

describe("theme and locale foundations", () => {
  it("keeps the permanent navigation order stable for every locale", () => {
    expect(MAIN_NAV_ITEMS.map((item) => item.to)).toEqual([
      "/",
      "/sessions",
      "/chats",
      "/clubs",
      "/deen",
      "/store",
      "/profile",
    ]);

    for (const locale of LOCALES) {
      for (const item of MAIN_NAV_ITEMS) {
        expect(translate(locale, `nav.${item.accent}`)).not.toBe(`nav.${item.accent}`);
      }
    }
  });

  it("changes text direction without changing theme or route", () => {
    expect(getLocaleDocumentAttributes("ar")).toEqual({ lang: "ar", dir: "rtl" });
    expect(getLocaleDocumentAttributes("ur")).toEqual({ lang: "ur", dir: "rtl" });
    expect(getLocaleDocumentAttributes("ms")).toEqual({ lang: "ms", dir: "ltr" });
  });

  it("emits deterministic document attributes for both themes", () => {
    expect(getThemeDocumentAttributes("day")).toEqual({
      className: "light",
      style: { colorScheme: "light" },
    });
    expect(getThemeDocumentAttributes("night")).toEqual({
      className: undefined,
      style: { colorScheme: "dark" },
    });
  });
});
