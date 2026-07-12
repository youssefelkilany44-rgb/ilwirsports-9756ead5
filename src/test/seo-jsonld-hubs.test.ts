/**
 * Validates Article and SportsEvent JSON-LD payloads emitted by the
 * sport hub and article surfaces using the shared validator. CI fails
 * the build on any structured-data error.
 */
import { describe, it, expect } from "vitest";
import {
  buildArticleJsonLd,
  buildSportsEventJsonLd,
  buildBreadcrumbJsonLd,
  buildSportsOrganizationJsonLd,
} from "@/lib/seo-jsonld";
import { validateJsonLd } from "@/lib/seo-jsonld-validate";

function assertOk(node: unknown) {
  const r = validateJsonLd(node);
  expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
  expect(r.ok).toBe(true);
}

describe("Hub & article JSON-LD validates", () => {
  it("article page", () => {
    assertOk(
      buildArticleJsonLd({
        url: "https://ilwirsports.app/blog/futsal-kl",
        title: "Futsal in KL",
        description: "Guide",
        datePublished: "2026-06-01",
        dateModified: "2026-06-02",
        image: "https://ilwirsports.app/og.jpg",
      }),
    );
  });

  it("sports/$sport hub (SportsOrganization + Breadcrumb)", () => {
    assertOk(
      buildSportsOrganizationJsonLd({
        url: "https://ilwirsports.app/sports/futsal",
        name: "Futsal on ILWIR",
        sport: "Futsal",
      }),
    );
    assertOk(
      buildBreadcrumbJsonLd([
        { name: "Home", url: "https://ilwirsports.app" },
        { name: "Sports", url: "https://ilwirsports.app/discover" },
        { name: "Futsal", url: "https://ilwirsports.app/sports/futsal" },
      ]),
    );
  });

  it("sports/$sport/$city hub event", () => {
    assertOk(
      buildSportsEventJsonLd({
        url: "https://ilwirsports.app/session/abc",
        name: "Friday Futsal KL",
        sport: "Futsal",
        startDate: "2026-06-10T19:00:00Z",
        city: "Kuala Lumpur",
      }),
    );
  });
});
