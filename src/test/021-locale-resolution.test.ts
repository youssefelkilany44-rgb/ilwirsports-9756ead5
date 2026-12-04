// 021 T007 / FR-040 — pure locale precedence: route → cookie → profile → Accept-Language → en.
import { describe, expect, it } from "vitest";
import { resolveRequestLocale } from "@/lib/locale-resolution";

describe("021 T007 resolveRequestLocale", () => {
  it("route wins over cookie, profile and header", () => {
    expect(
      resolveRequestLocale({ routeLocale: "ar", cookie: "fr", profileLocale: "tr", acceptLanguage: "id" }),
    ).toEqual({ locale: "ar", dir: "ltr", source: "route" });
  });

  it("explicit cookie wins over profile and header when there is no route locale", () => {
    expect(
      resolveRequestLocale({ routeLocale: null, cookie: "ur", profileLocale: "fr", acceptLanguage: "en" }),
    ).toEqual({ locale: "ur", dir: "ltr", source: "cookie" });
  });

  it("profile applies when route and cookie are absent", () => {
    expect(
      resolveRequestLocale({ routeLocale: null, cookie: null, profileLocale: "ms", acceptLanguage: "ar" }),
    ).toEqual({ locale: "ms", dir: "ltr", source: "profile" });
  });

  it("an unsupported cookie falls through to the next step, never errors", () => {
    expect(
      resolveRequestLocale({ routeLocale: null, cookie: "xx", profileLocale: null, acceptLanguage: "tr-TR,en;q=0.5" }),
    ).toEqual({ locale: "tr", dir: "ltr", source: "header" });
  });

  it("weighted Accept-Language picks the highest q among supported locales", () => {
    expect(
      resolveRequestLocale({ routeLocale: null, cookie: null, profileLocale: null, acceptLanguage: "de;q=0.9,fr;q=0.8,ar;q=0.95" }),
    ).toEqual({ locale: "ar", dir: "ltr", source: "header" });
  });

  it.each(["ar;q=2,fr;q=0.8", "ar;q=-1,fr;q=0.8", "ar;q=no,fr;q=0.8", "ar;q=0,fr;q=0.8"])("ignores unacceptable weights: %s", (acceptLanguage) => {
    expect(resolveRequestLocale({ acceptLanguage })).toEqual({ locale: "fr", dir: "ltr", source: "header" });
  });

  it("rejects malformed tags instead of accepting a supported first fragment", () => {
    expect(resolveRequestLocale({ routeLocale: "ar-???", cookie: "fr" }).source).toBe("cookie");
  });

  it("preserves header order when supported languages have equal weights", () => {
    expect(resolveRequestLocale({ acceptLanguage: "ur;q=0.8, ar;q=0.8" }).locale).toBe("ur");
  });

  it("nothing usable falls back to en", () => {
    expect(
      resolveRequestLocale({ routeLocale: "zz", cookie: "", profileLocale: null, acceptLanguage: "de,ja" }),
    ).toEqual({ locale: "en", dir: "ltr", source: "default" });
  });
});
