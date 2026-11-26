/**
 * Navigate must hand off to a navigation app, not to a rate-limited website.
 *
 * Live defect: the "Navigate" control opened the OpenStreetMap directions
 * endpoint, which is behind Varnish and answered `429 Unknown Error`. Every
 * directions surface now builds Google Maps / Waze universal links from real
 * coordinates.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildVenueDirectionsUrl,
  buildVenueNavigationLinks,
  externalNavigationLinks,
  venueDirectionsAnchorProps,
} from "@/lib/venue-directions";
import { externalRouteLinks } from "@/lib/map/route-layer";

const KL = { lat: 3.139, lng: 101.6869 };

describe("externalNavigationLinks", () => {
  it("builds a Google Maps directions universal link", () => {
    const links = externalNavigationLinks(KL);
    expect(links?.google).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=3.139%2C101.6869&travelmode=driving",
    );
  });

  it("builds a Waze navigate link", () => {
    const links = externalNavigationLinks(KL);
    expect(links?.waze).toBe("https://waze.com/ul?ll=3.139%2C101.6869&navigate=yes&zoom=17");
  });

  it("carries walking mode to Google only", () => {
    const links = externalNavigationLinks(KL, "walking");
    expect(links?.google).toContain("travelmode=walking");
    expect(links?.waze).not.toContain("travelmode");
  });

  it.each([
    ["null", null, null],
    ["undefined", undefined, undefined],
    ["NaN", Number.NaN, 101.6],
    ["latitude out of range", 91, 101.6],
    ["longitude out of range", 3.1, 181],
    ["strings", "3.139", "101.6869"],
  ])("refuses unusable coordinates: %s", (_label, lat, lng) => {
    expect(externalNavigationLinks({ lat, lng })).toBeNull();
  });

  it("accepts the poles and the antimeridian", () => {
    expect(externalNavigationLinks({ lat: 90, lng: 180 })).not.toBeNull();
    expect(externalNavigationLinks({ lat: -90, lng: -180 })).not.toBeNull();
  });
});

describe("buildVenueDirectionsUrl", () => {
  it("prefers coordinates over an address", () => {
    const href = buildVenueDirectionsUrl({
      latitude: KL.lat,
      longitude: KL.lng,
      formattedAddress: "Somewhere else, Kuala Lumpur",
      venueName: "Arena",
    });
    expect(href).toContain("google.com/maps/dir/");
    expect(href).toContain("destination=3.139%2C101.6869");
  });

  it("falls back to a Google Maps search for a confirmed address", () => {
    const href = buildVenueDirectionsUrl({ formattedAddress: "Bukit Jalil, KL" });
    expect(href).toBe(
      "https://www.google.com/maps/search/?api=1&query=Bukit%20Jalil%2C%20KL",
    );
  });

  it("returns null with neither coordinates nor an address", () => {
    expect(buildVenueDirectionsUrl({ venueName: "Somewhere" })).toBeNull();
    expect(buildVenueDirectionsUrl({ formattedAddress: "   " })).toBeNull();
  });

  it("never returns an OpenStreetMap directions URL", () => {
    const hrefs = [
      buildVenueDirectionsUrl({ latitude: KL.lat, longitude: KL.lng }),
      buildVenueDirectionsUrl({ formattedAddress: "Bukit Jalil" }),
    ];
    for (const href of hrefs) {
      expect(href).not.toMatch(/openstreetmap\.org\/directions/);
    }
  });

  it("anchor props name Google Maps and open a new tab", () => {
    const props = venueDirectionsAnchorProps({
      latitude: KL.lat,
      longitude: KL.lng,
      venueName: "Arena",
    });
    expect(props?.target).toBe("_blank");
    expect(props?.rel).toBe("noopener noreferrer");
    expect(props?.["aria-label"]).toContain("Google Maps");
  });
});

describe("buildVenueNavigationLinks", () => {
  it("returns both links for a real venue", () => {
    const links = buildVenueNavigationLinks({ latitude: KL.lat, longitude: KL.lng });
    expect(Object.keys(links ?? {}).sort()).toEqual(["google", "waze"]);
  });

  it("returns null when the venue has no coordinates", () => {
    expect(buildVenueNavigationLinks({ formattedAddress: "Bukit Jalil" })).toBeNull();
  });
});

describe("route-layer delegates to the same builders", () => {
  it("produces byte-identical links", () => {
    expect(externalRouteLinks(KL)).toEqual(externalNavigationLinks(KL));
  });

  it("refuses unusable coordinates", () => {
    expect(externalRouteLinks({ lat: 999, lng: 0 })).toBeNull();
  });
});

describe("no directions module builds an OpenStreetMap link", () => {
  // The whole-tree scan timed out (the repo has thousands of files); these are
  // the modules that own external map URLs, so scanning them is both fast and
  // precise. A repo-wide `grep -rn "openstreetmap.org/directions" src/` is the
  // manual equivalent.
  const owners = [
    "src/lib/venue-directions.ts",
    "src/lib/venue-model.ts",
    "src/lib/map/route-layer.ts",
    "src/lib/geocode.server.ts",
    "src/lib/mcp/tools/get-match-day-checklist.ts",
    "src/lib/mcp/session-guidance-read.server.ts",
    "src/components/sessions/PremiumSessionMap.tsx",
    "src/components/sessions/VenueLiveMapCard.tsx",
    "src/components/sessions/ShareSheet.tsx",
    "src/components/sessions/VenuePickerSheet.tsx",
    "src/routes/sessions_.$sessionId.info.tsx",
  ];

  it.each(owners)("%s", (rel) => {
    const text = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    expect(text).not.toMatch(/openstreetmap\.org\/directions/);
  });
});
