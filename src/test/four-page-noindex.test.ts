import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Execute the real head callbacks without running their database loaders.
function routeHead(file: string) {
  const source = readFileSync(file, "utf8");
  const start = source.indexOf("  head: ");
  const end = source.indexOf("  component:", start);
  if (start < 0 || end < 0) throw new Error(`Head callback not found: ${file}`);
  const callback = source.slice(start + "  head: ".length, end).trim().replace(/,$/, "");
  const javascript = ts.transpile(`const head = ${callback};`, { target: ts.ScriptTarget.ES2022 });
  return new Function("APP_ORIGIN", "APP_BRAND", "shareUrl", "WRITTEN_CITY_DESCRIPTIONS", "ogCardUrl", "jsonLdScript", "buildBreadcrumbJsonLd", "OG_CARD_TYPE", "OG_CARD_WIDTH", "OG_CARD_HEIGHT", `${javascript}; return head;`)(
    "https://ilwirsports.app", "ILWIR SPORTS",
    { elite: () => "https://ilwirsports.app/elite", shippingReturns: () => "https://ilwirsports.app/shipping-returns" },
    {}, () => "https://ilwirsports.app/og.png", (value: unknown) => value, (value: unknown) => value,
    "image/png", 1200, 630,
  );
}

const cityHead = routeHead("src/routes/sports.$sport.$city.tsx");
function cityRobots(sport: string, city: string, indexable = true) {
  const result = cityHead({ params: { sport, city }, loaderData: {
    sport: { name: sport }, city: { name: city }, recentSessions: [], indexable,
  } });
  return result.meta.find((entry: { name?: string }) => entry.name === "robots")?.content;
}

describe("four-page robots exceptions", () => {
  // 2026-12-14: the hardcoded football city list is gone. These two pages are
  // noindex because the loader says they are thin (one club, no sessions), not
  // because a name is in a list - so the sitemap, which asks the same rule, can
  // no longer disagree with them.
  it("noindexes /sports/football/kuala-lumpur when the loader says it is thin", () => {
    expect(cityRobots("football", "kuala-lumpur", false)).toBe("noindex, follow");
  });
  it("noindexes /sports/football/wangsa-maju when the loader says it is thin", () => {
    expect(cityRobots("football", "wangsa-maju", false)).toBe("noindex, follow");
  });
  it("does not noindex those cities when they carry real inventory", () => {
    expect(cityRobots("football", "kuala-lumpur", true)).toBeUndefined();
    expect(cityRobots("football", "wangsa-maju", true)).toBeUndefined();
  });
  it("noindexes /elite", () => {
    expect(routeHead("src/routes/elite.tsx")().meta.find((entry: { name?: string }) => entry.name === "robots")?.content).toBe("noindex, follow");
  });
  // 2026-12-14: /shipping-returns became indexable. It is a policy page a buyer
  // needs, and it is the only page that states the delivery window and the
  // 14-day returns route. The sitemap was right and the noindex was wrong.
  it("does not noindex /shipping-returns", () => {
    expect(routeHead("src/routes/shipping-returns.tsx")().meta.find((entry: { name?: string }) => entry.name === "robots")?.content).toBeUndefined();
  });
  it("does not noindex other football cities or other sports in these cities", () => {
    expect(cityRobots("football", "petaling-jaya")).toBeUndefined();
    expect(cityRobots("futsal", "kuala-lumpur")).toBeUndefined();
    expect(cityRobots("badminton", "wangsa-maju")).toBeUndefined();
  });
  it("preserves the existing thin-hub robots guard", () => {
    expect(cityRobots("futsal", "petaling-jaya", false)).toBe("noindex, follow");
  });
});