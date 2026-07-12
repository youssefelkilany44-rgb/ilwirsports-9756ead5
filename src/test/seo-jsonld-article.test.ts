import { describe, it, expect } from "vitest";
import {
  buildArticleJsonLd,
  buildSportsEventJsonLd,
  buildBreadcrumbJsonLd,
} from "@/lib/seo-jsonld";

describe("Article JSON-LD", () => {
  it("includes required fields", () => {
    const a = buildArticleJsonLd({
      url: "https://ilwirsports.app/blog/x",
      title: "Hello",
      description: "Desc",
      datePublished: "2026-01-01",
    });
    expect(a["@type"]).toBe("Article");
    expect(a.headline).toBe("Hello");
    expect(a.datePublished).toBe("2026-01-01");
    expect(a.image[0]).toMatch(/^https?:/);
    expect((a.mainEntityOfPage as any)["@id"]).toContain("/blog/x");
    expect((a.author as any).name).toBeTruthy();
    expect((a.publisher as any).name).toBeTruthy();
  });
});

describe("SportsEvent JSON-LD", () => {
  it("includes required fields", () => {
    const e = buildSportsEventJsonLd({
      url: "https://ilwirsports.app/session/x",
      name: "Friday Futsal",
      sport: "Futsal",
      startDate: "2026-06-10T19:00:00Z",
      city: "Kuala Lumpur",
    });
    expect(e["@type"]).toBe("SportsEvent");
    expect(e.name).toBe("Friday Futsal");
    expect(e.startDate).toBeTruthy();
    expect((e.location as any).address.addressLocality).toBe("Kuala Lumpur");
    expect(e.eventStatus).toContain("EventScheduled");
  });
});

describe("BreadcrumbList JSON-LD", () => {
  it("numbers positions sequentially", () => {
    const b = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://ilwirsports.app" },
      { name: "Blog", url: "https://ilwirsports.app/blog" },
    ]);
    expect(b.itemListElement[0].position).toBe(1);
    expect(b.itemListElement[1].position).toBe(2);
  });
});
