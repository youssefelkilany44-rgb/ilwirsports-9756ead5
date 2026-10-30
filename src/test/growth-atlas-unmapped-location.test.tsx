import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnmappedLocationNote } from "@/components/admin/GrowthAtlas";
import { lookupCity } from "@/lib/admin-cities";

// T019 / FR-005 — rendered-output assertions (S2): the Atlas must say
// "Location not available" for players with no traceable city, and an
// unnormalised city must never resolve to a pin coordinate.
describe("T019 / FR-005: Growth Atlas never pins an untraceable city", () => {
  it("renders the 'Location not available' label with the player count", () => {
    const html = renderToStaticMarkup(<UnmappedLocationNote unmapped={3} />);

    expect(html).toContain("Location not available");
    expect(html).toContain("3 eligible players");
    expect(html).toContain("not pinned");
  });

  it("uses the singular form for exactly one untraceable player", () => {
    const html = renderToStaticMarkup(<UnmappedLocationNote unmapped={1} />);

    expect(html).toContain("1 eligible player ");
  });

  it("negative control: renders nothing when every player has a traceable city", () => {
    expect(renderToStaticMarkup(<UnmappedLocationNote unmapped={0} />)).toBe("");
  });

  it("negative control: an unnormalised city string resolves to no coordinate, so no pin", () => {
    expect(lookupCity("Zzyzx Untraceable Hamlet")).toBeNull();
    expect(lookupCity("")).toBeNull();
    expect(lookupCity(null)).toBeNull();
  });
});
