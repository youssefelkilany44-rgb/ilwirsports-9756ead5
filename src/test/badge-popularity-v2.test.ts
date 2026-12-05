import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const mig = read("supabase/migrations/20261205190000_badge_popularity_v2_distinct_buyers.sql");
const card = read("src/components/store/Storefront.tsx");
const i18n = read("src/lib/i18n/domains/store-pdp-journey.ts");

describe("popularity badge v2", () => {
  it("counts distinct buyers, keeps free claims separate, excludes test accounts, gates the catalog", () => {
    expect(mig).toContain("COUNT(DISTINCT s.buyer)");
    expect(mig).toContain("p.price_cents = 0");
    expect(mig).toContain("_min_free integer := 25");
    expect(mig).toContain("'%@example.com'");
    expect(mig).toContain("'%@ilwirsports.app'");
    expect(mig).toContain("has_role(o.user_id, 'admin'::app_role)");
    expect(mig).toContain("_catalog < 4");
    expect(mig).toContain("LEAST(2, GREATEST(1, _catalog / 3))");
    expect(mig).toContain("pg_try_advisory_xact_lock");
  });
  it("card chip is compact: single line, flat, short label, free products say Most claimed", () => {
    expect(card).toMatch(/store-card-badge[\s\S]{0,200}truncate whitespace-nowrap/);
    expect(card).toContain('"mostClaimed" : "popularShort"');
  });
  it("short labels exist in all 8 locales", () => {
    expect((i18n.match(/"store\.badge\.popularShort"/g) ?? []).length).toBe(8);
    expect((i18n.match(/"store\.badge\.mostClaimed"/g) ?? []).length).toBe(8);
  });
});
