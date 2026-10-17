// 021 T010 / FR-041, FR-042 — worship and ad-forbidden route policy.
import { describe, expect, it } from "vitest";
import { isWorshipContext, isAdForbiddenRoute } from "@/lib/worship-privacy";

import { LOCALES as UI_LOCALES } from "@/lib/i18n";
import { ALL_LOCALES as MARKET_LOCALES } from "@/lib/locales";
const LOCALES = ["", ...UI_LOCALES.map((locale) => `/${locale}`), ...MARKET_LOCALES.map((locale) => `/${locale.code.toLowerCase()}`)];

describe("021 T010 worship and ad route policy", () => {
  it("every worship route, in every locale prefix, is worship context", () => {
    for (const p of LOCALES) {
      expect(isWorshipContext(`${p}/deen`)).toBe(true);
      expect(isWorshipContext(`${p}/deen/prayer-times`)).toBe(true);
      expect(isWorshipContext(`${p}/settings/barakah`)).toBe(true);
    }
  });

  it("non-worship sports routes are not worship context", () => {
    expect(isWorshipContext("/sessions")).toBe(false);
    expect(isWorshipContext("/store")).toBe(false);
    expect(isWorshipContext("/deenfoo")).toBe(false);
  });

  it("worship, private messaging, checkout, orders, library, settings and admin never serve ads", () => {
    for (const p of LOCALES) {
      for (const route of ["/deen", "/dm/abc", "/chats", "/sessions/x/chat", "/clubs/x/chat", "/checkout", "/checkout/guest", "/orders", "/library", "/settings/privacy", "/admin/users"]) {
        expect(isAdForbiddenRoute(`${p}${route}`)).toBe(true);
      }
    }
  });

  it("public browse routes are ad-eligible", () => {
    expect(isAdForbiddenRoute("/")).toBe(false);
    expect(isAdForbiddenRoute("/sessions")).toBe(false);
    expect(isAdForbiddenRoute("/store")).toBe(false);
    expect(isAdForbiddenRoute("/leaderboards")).toBe(false);
  });
});
