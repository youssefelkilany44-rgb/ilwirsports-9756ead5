import { describe, it, expect } from "vitest";
import { Route } from "@/routes/__root";

type AnyHead = (ctx: { matches: any[] }) => { links: { rel: string; hrefLang?: string; href: string }[] };

const head = Route.options.head as unknown as AnyHead;
const alternates = (pathname: string, routeId?: string) => {
  const out = head({ matches: [{ pathname, routeId }] as any });
  return (out.links ?? []).filter((l) => l.rel === "alternate");
};

describe("root head hreflang pairing", () => {
  it("emits the full reciprocal locale set + x-default for the homepage", () => {
    // Spec 018 (c421d1d1d) widened this from en/ms to every served locale. Each
    // of these homepages was verified live on 2026-10-11 to render its own
    // language (e.g. /ar-sa -> <html lang="ar-SA" dir="rtl">), so the set is honest.
    const alts = alternates("/");
    const langs = alts.map((a) => a.hrefLang);
    expect(langs).toEqual(["en-MY", "ms-MY", "ar-SA", "id-ID", "tr-TR", "ur-PK", "fr-FR", "x-default"]);
    expect(new Set(langs).size).toBe(langs.length);
    expect(alts.find((a) => a.hrefLang === "en-MY")?.href).toBe(
      "https://ilwirsports.app/en-my",
    );
    expect(alts.find((a) => a.hrefLang === "ms-MY")?.href).toBe(
      "https://ilwirsports.app/ms-my",
    );
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/",
    );
  });

  it("pairs a deep path that has a locale twin without stacking prefixes", () => {
    const alts = alternates("/club/kl-fc");
    expect(alts.find((a) => a.hrefLang === "ms-MY")?.href).toBe(
      "https://ilwirsports.app/ms-my/club/kl-fc",
    );
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/club/kl-fc",
    );
  });

  it("strips an existing locale prefix so alternates never double up", () => {
    const alts = alternates("/en-my/futsal-kuala-lumpur");
    expect(alts.find((a) => a.hrefLang === "en-MY")?.href).toBe(
      "https://ilwirsports.app/en-my/futsal-kuala-lumpur",
    );
    expect(alts.find((a) => a.hrefLang === "ms-MY")?.href).toBe(
      "https://ilwirsports.app/ms-my/futsal-kuala-lumpur",
    );
    expect(alts.some((a) => a.href.includes("/en-my/en-my"))).toBe(false);
  });

  it("normalizes a trailing slash", () => {
    const alts = alternates("/club/kl-fc/");
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/club/kl-fc",
    );
  });

  it("never advertises locale alternates that would 404 (tab hubs have no twin)", () => {
    for (const p of ["/store", "/sessions", "/clubs", "/deen", "/sessions/", "/futsal-malaysia"]) {
      expect(alternates(p), p).toEqual([]);
    }
  });

  it("stays quiet on leaves that emit their own hreflang set (no duplicates)", () => {
    expect(alternates("/en-my/session/abc", "/$locale/session/$slug")).toEqual([]);
    expect(alternates("/ms-my/club/kl-fc", "/$locale/club/$slug")).toEqual([]);
  });
});
