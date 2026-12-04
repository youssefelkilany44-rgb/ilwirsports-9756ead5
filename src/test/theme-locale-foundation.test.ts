import { describe, expect, it, vi } from "vitest";
import {
  clearLocaleCookie,
  getLocaleDocumentAttributes,
  LOCALES,
  LOCALE_COOKIE_NAME,
  translate,
} from "@/lib/i18n";
import { MAIN_NAV_ITEMS } from "@/lib/main-nav";
import {
  clearThemeModeCookie,
  getThemeDocumentAttributes,
  THEME_PREFS_COOKIE_NAME,
} from "@/lib/theme-prefs";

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

  it("keeps layout direction permanently ltr while updating lang cleanly (R174)", () => {
    expect(getLocaleDocumentAttributes("ar")).toEqual({ lang: "ar", dir: "ltr" });
    expect(getLocaleDocumentAttributes("ur")).toEqual({ lang: "ur", dir: "ltr" });
    expect(getLocaleDocumentAttributes("ms")).toEqual({ lang: "ms", dir: "ltr" });
    expect(getLocaleDocumentAttributes("zh")).toEqual({ lang: "zh-Hans", dir: "ltr" });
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

  it("expires SSR locale and theme cookies when settings are reset", () => {
    const originalCookieDescriptor = Object.getOwnPropertyDescriptor(document, "cookie");
    const cookieSetter = vi.fn();
    Object.defineProperty(document, "cookie", {
      configurable: true,
      get: () => "",
      set: cookieSetter,
    });

    clearLocaleCookie();
    clearThemeModeCookie();

    expect(cookieSetter).toHaveBeenCalledWith(
      `${LOCALE_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`,
    );
    expect(cookieSetter).toHaveBeenCalledWith(
      `${THEME_PREFS_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`,
    );
    if (originalCookieDescriptor) {
      Object.defineProperty(document, "cookie", originalCookieDescriptor);
    }
  });
});
