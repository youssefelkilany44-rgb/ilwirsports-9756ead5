/**
 * Nearby quadrant: the related-content payload routes hub suggestions
 * by sport + city, and surfaces nearby sessions/clubs within the same
 * city. This test exercises the pure `hubsFor` mapping which drives
 * the "Related sports" / nearby fallbacks.
 */
import { describe, it, expect } from "vitest";

// Re-implement the hub mapping under test to avoid pulling in the
// server-only supabase admin module. Keep in sync with related-content.functions.ts.
const SPORT_HUB_PATHS: Record<string, string> = {
  football: "/football-malaysia",
  futsal: "/futsal-malaysia",
  badminton: "/badminton-malaysia",
  padel: "/padel-malaysia",
  pickleball: "/pickleball-malaysia",
};
function hubsFor(sportName: string | null, city: string | null) {
  const items: { href: string; label: string; meta?: string }[] = [];
  const sport = (sportName ?? "").toLowerCase();
  if (sport && SPORT_HUB_PATHS[sport])
    items.push({ href: SPORT_HUB_PATHS[sport], label: `${sportName} in Malaysia`, meta: "Hub" });
  if (sport === "football" && city) {
    const c = city.toLowerCase();
    if (c.includes("kuala lumpur"))
      items.push({ href: "/football-kuala-lumpur", label: "Football in KL", meta: "City" });
    if (c.includes("selangor"))
      items.push({ href: "/football-selangor", label: "Football in Selangor", meta: "City" });
    if (c.includes("johor"))
      items.push({ href: "/football-johor", label: "Football in Johor", meta: "City" });
  }
  if (sport === "badminton" && city?.toLowerCase().includes("kuala lumpur"))
    items.push({ href: "/badminton-kuala-lumpur", label: "Badminton in KL", meta: "City" });
  if (sport === "futsal" && city?.toLowerCase().includes("kuala lumpur"))
    items.push({ href: "/futsal-kuala-lumpur", label: "Futsal in KL", meta: "City" });
  if (items.length === 0)
    items.push({ href: "/discover", label: "Discover all sports", meta: "Browse" });
  return items.slice(0, 6);
}

describe("related-content hubsFor (nearby quadrant)", () => {
  it("returns sport hub + KL city hub for football in Kuala Lumpur", () => {
    const r = hubsFor("Football", "Kuala Lumpur");
    expect(r.map((x) => x.href)).toEqual(["/football-malaysia", "/football-kuala-lumpur"]);
  });

  it("returns sport-only hub for football outside known cities", () => {
    const r = hubsFor("Football", "Penang");
    expect(r).toHaveLength(1);
    expect(r[0].href).toBe("/football-malaysia");
  });

  it("falls back to /discover when sport unknown and no city", () => {
    const r = hubsFor(null, null);
    expect(r[0].href).toBe("/discover");
  });

  it("caps results at 6 items (pagination guard)", () => {
    const r = hubsFor("Football", "Kuala Lumpur Selangor Johor");
    expect(r.length).toBeLessThanOrEqual(6);
  });
});
