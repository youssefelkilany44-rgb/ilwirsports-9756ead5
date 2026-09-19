import { describe, it, expect } from "vitest";
import { Route } from "@/routes/__root";

type AnyHead = (ctx: { matches: any[] }) => { links: { rel: string; hrefLang?: string; href: string }[] };

const head = Route.options.head as unknown as AnyHead;
const alternates = (pathname: string) => {
  const out = head({ matches: [{ pathname }] as any });
  return (out.links ?? []).filter((l) => l.rel === "alternate");
};

describe("root head hreflang pairing", () => {
  it("emits en-MY / ms-MY / x-default alternates for the homepage", () => {
    const alts = alternates("/");
    const langs = alts.map((a) => a.hrefLang);
    expect(langs).toEqual(["en-MY", "ms-MY", "x-default"]);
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

  it("pairs a deep non-locale path without stacking prefixes", () => {
    const alts = alternates("/store");
    expect(alts.find((a) => a.hrefLang === "ms-MY")?.href).toBe(
      "https://ilwirsports.app/ms-my/store",
    );
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/store",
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
    const alts = alternates("/sessions/");
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/sessions",
    );
  });
});
