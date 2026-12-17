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

  it("advertises nothing on a club twin: the locale club pages serve noindex", () => {
    // Measured 2026-12-17: /ms-my/club/kl-fc answers 200 with
    // <meta name="robots" content="noindex, follow"> and a canonical to
    // /clubs/kl-fc. Naming it as an hreflang alternate would promise a crawler
    // a page we then tell it to drop, so it is left out entirely.
    expect(alternates("/club/kl-fc")).toEqual([]);
  });

  it("advertises nothing on a city twin: the locale city pages serve noindex", () => {
    // Measured 2026-12-17: /ms-my/futsal-kuala-lumpur and
    // /en-my/futsal-kuala-lumpur both answer 200 with the same
    // <meta name="robots" content="noindex, follow">, and each is self-canonical.
    expect(alternates("/en-my/futsal-kuala-lumpur")).toEqual([]);
    expect(alternates("/ms-my/futsal-kuala-lumpur")).toEqual([]);
  });

  it("emits the same self-referential set on every locale home as on the root", () => {
    const expected = ["en-MY", "ms-MY", "ar-SA", "id-ID", "tr-TR", "ur-PK", "fr-FR", "x-default"];
    for (const p of ["/", "/en-my/", "/ms-my", "/ar-sa", "/fr-fr"]) {
      const alts = alternates(p);
      expect(alts.map((a) => a.hrefLang), p).toEqual(expected);
      // en-MY names /en-my, not the root: they are two indexable pages and the
      // alternate must name the locale one. x-default is what points at the root.
      expect(alts.find((a) => a.hrefLang === "en-MY")?.href, p).toBe("https://ilwirsports.app/en-my");
      expect(alts.find((a) => a.hrefLang === "ms-MY")?.href, p).toBe("https://ilwirsports.app/ms-my");
      expect(alts.find((a) => a.hrefLang === "x-default")?.href, p).toBe("https://ilwirsports.app/");
    }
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

