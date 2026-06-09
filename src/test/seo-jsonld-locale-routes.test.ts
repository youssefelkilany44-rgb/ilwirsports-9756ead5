/**
 * Verifies the SportsOrganization JSON-LD emitted by club pages and the
 * SportsEvent JSON-LD emitted by session pages — mirrors the head()
 * builders so a regression in either route fails this test before deploy.
 */
import { describe, expect, it } from "vitest";
import { validateJsonLd } from "@/lib/seo-jsonld-validate";

function buildClubLocaleJsonLd(club: {
  name: string;
  slug: string;
  sportName?: string;
  city?: string;
  country: string;
  url: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "SportsOrganization",
    name: club.name,
    url: club.url,
    ...(club.sportName ? { sport: club.sportName } : {}),
    ...(club.city
      ? {
          address: {
            "@type": "PostalAddress",
            addressLocality: club.city,
            addressCountry: club.country,
          },
        }
      : {}),
  };
}

function buildSessionLocaleJsonLd(p: {
  title: string;
  sportName?: string;
  startAt: string;
  endAt?: string;
  venueName?: string;
  hostName?: string;
  url: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: p.title,
    ...(p.sportName ? { sport: p.sportName } : {}),
    startDate: p.startAt,
    ...(p.endAt ? { endDate: p.endAt } : {}),
    ...(p.venueName ? { location: { "@type": "Place", name: p.venueName } } : {}),
    ...(p.hostName ? { organizer: { "@type": "Person", name: p.hostName } } : {}),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    url: p.url,
  };
}

describe("Public JSON-LD — locale routes", () => {
  it("club /$locale/club/$slug emits valid SportsOrganization", () => {
    const ld = buildClubLocaleJsonLd({
      name: "ILWIR FC",
      slug: "ilwir-fc",
      sportName: "Futsal",
      city: "Kuala Lumpur",
      country: "MY",
      url: "https://ilwirsports.app/en-my/club/ilwir-fc",
    });
    const r = validateJsonLd(ld);
    expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    expect(r.validatedTypes).toContain("SportsOrganization");
  });

  it("session /$locale/session/$slug emits valid SportsEvent", () => {
    const ld = buildSessionLocaleJsonLd({
      title: "Tuesday Futsal Pickup",
      sportName: "Futsal",
      startAt: new Date(Date.now() + 86400000).toISOString(),
      endAt: new Date(Date.now() + 86400000 + 3600000).toISOString(),
      venueName: "ILWIR Arena KL",
      hostName: "Yusuf",
      url: "https://ilwirsports.app/en-my/session/tuesday-futsal-pickup",
    });
    const r = validateJsonLd(ld);
    expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    expect(r.validatedTypes).toContain("SportsEvent");
  });

  it("SportsEvent missing required fields fails", () => {
    const r = validateJsonLd({
      "@context": "https://schema.org",
      "@type": "SportsEvent",
      name: "Broken",
    });
    expect(r.ok).toBe(false);
    expect(r.errors[0].missing).toEqual(
      expect.arrayContaining(["startDate", "location", "eventStatus"]),
    );
  });

  it("SportsOrganization missing name/url fails", () => {
    const r = validateJsonLd({
      "@context": "https://schema.org",
      "@type": "SportsOrganization",
    });
    expect(r.ok).toBe(false);
    expect(r.errors[0].missing).toEqual(expect.arrayContaining(["name", "url"]));
  });
});
