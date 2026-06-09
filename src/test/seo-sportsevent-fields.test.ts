/**
 * SEO regression: SportsEvent JSON-LD must always have a valid ISO 8601
 * `startDate` and a non-empty `location.name`. Affects key routes that
 * render SportsEvent: tournament, session, sport-city pages.
 */
import { describe, expect, it } from "vitest";
import { buildSportsEventJsonLd } from "@/lib/seo-jsonld";

const ISO_8601 =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function assertSportsEvent(o: any) {
  expect(o["@type"]).toBe("SportsEvent");
  expect(typeof o.startDate).toBe("string");
  expect(o.startDate).toMatch(ISO_8601);
  expect(Number.isNaN(new Date(o.startDate).getTime())).toBe(false);
  expect(o.location).toBeTruthy();
  expect(typeof o.location.name).toBe("string");
  expect(o.location.name.trim().length).toBeGreaterThan(0);
  expect(o.eventStatus).toBe("https://schema.org/EventScheduled");
}

describe("SportsEvent JSON-LD regression", () => {
  it("full venue + city emits valid ISO startDate and location.name", () => {
    assertSportsEvent(
      buildSportsEventJsonLd({
        url: "https://ilwirsports.app/tournament/x",
        name: "KL Futsal Cup",
        sport: "Futsal",
        startDate: "2026-07-12T10:00:00Z",
        city: "Kuala Lumpur",
        country: "MY",
        venueName: "Arena KL",
      }),
    );
  });

  it("missing venueName falls back to city for location.name", () => {
    const o = buildSportsEventJsonLd({
      url: "https://ilwirsports.app/session/x",
      name: "Weekend pickup",
      sport: "Football",
      startDate: "2026-06-20",
      city: "Petaling Jaya",
      country: "MY",
    });
    assertSportsEvent(o);
    expect(o.location.name).toBe("Petaling Jaya");
  });

  it("missing venue and city falls back to a non-empty placeholder", () => {
    const o = buildSportsEventJsonLd({
      url: "https://ilwirsports.app/tournament/y",
      name: "Open",
      sport: "Padel",
      startDate: "2026-08-01T09:30:00+08:00",
    });
    assertSportsEvent(o);
  });

  it("rejects garbage startDate at the regression boundary", () => {
    const o = buildSportsEventJsonLd({
      url: "x",
      name: "x",
      sport: "x",
      startDate: "not-a-date",
    });
    expect(o.startDate).not.toMatch(ISO_8601);
  });
});
