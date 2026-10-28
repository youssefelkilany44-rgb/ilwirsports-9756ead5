import { describe, expect, it } from "vitest";
import {
  READ_PATH_EXCLUSIONS,
  audit,
  classify,
} from "../../scripts/audit-read-path-exclusions.mjs";

/**
 * T244 / S-Z03 — a read function must not redefine a product rule.
 *
 * The failure this guards against is quiet: someone adds `AND status <> 'x'` to
 * a `list_*` function, the number gets smaller, and nothing anywhere says the
 * number was redefined. The audit reads the migrations, so it catches that at
 * review time instead of at a player's complaint.
 */
describe("022 T244 — read paths do not hide product rules", () => {
  const rows = audit();

  it("scans the whole read surface, not a sample", () => {
    // 29 names appear in the migrations; later `CREATE OR REPLACE` collapses to
    // the last definition, so a lower count means the extractor broke, not that
    // the surface shrank.
    expect(rows.length).toBeGreaterThanOrEqual(29);
    expect(rows.every((r) => /^(get|list)_/.test(r.fn))).toBe(true);
  });

  it("leaves no exclusion without a verdict", () => {
    const offenders = rows.flatMap((r) =>
      r.violations.map((v) => `${r.fn}: ${v.predicate} → ${v.verdict}`),
    );
    expect(offenders).toEqual([]);
  });

  it("every product rule cites a spec", () => {
    const rules = READ_PATH_EXCLUSIONS.filter((e) => e.verdict === "product-rule");
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule.spec, `${rule.fn} must cite a spec`).toBeTruthy();
      expect(rule.spec).toMatch(/^specs\/\d{3}-/);
    }
  });

  it("names the two product rules the code actually applies", () => {
    const byFn = (fn: string) => rows.find((r) => r.fn === fn);
    expect(byFn("get_my_total_xp")?.exclusions.map((e) => e.predicate)).toContain(
      "x.reason::text IS DISTINCT FROM 'flex_honours'",
    );
    expect(byFn("get_venue_activity_counts")?.exclusions.map((e) => e.predicate)).toContain(
      "status <> 'cancelled'",
    );
  });

  it("does not mistake row ownership for an exclusion", () => {
    const body = `
      SELECT COALESCE(SUM(x.amount), 0)::bigint
      FROM public.xp_events AS x
      WHERE x.user_id = (SELECT auth.uid())
    `;
    expect(classify("get_synthetic", body)).toEqual([]);
  });

  // Negative control: if the detector cannot see a rule planted in front of it,
  // the four assertions above prove nothing.
  it("flags a planted product rule as UNCLAIMED", () => {
    const body = `
      SELECT count(*)
      FROM public.sessions AS s
      WHERE s.venue_id = ANY(_venue_ids)
        AND s.status <> 'cancelled'
        AND s.sport_id IS NOT NULL
    `;
    const found = classify("list_synthetic_thing", body);
    expect(found).toHaveLength(1);
    expect(found[0].verdict).toBe("UNCLAIMED");
    expect(found[0].predicate).toBe("s.status <> 'cancelled'");
  });

  it("flags a planted NOT IN as UNCLAIMED too", () => {
    const body = `SELECT 1 FROM public.leagues AS l WHERE l.status NOT IN ('draft','archived')`;
    const found = classify("list_synthetic_league", body);
    expect(found.map((f) => f.verdict)).toEqual(["UNCLAIMED"]);
  });
});
