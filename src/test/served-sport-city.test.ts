import { describe, expect, it } from "vitest";
import { isServedSportCityHref, isServedSportCitySlug, keepServedLink } from "@/lib/served-sport-city";

describe("served sport-city pages come from route files", () => {
  it("serves slugs that have a route file and rejects the rest", () => {
    expect(isServedSportCitySlug("futsal-kuala-lumpur")).toBe(true);
    expect(isServedSportCitySlug("badminton-malaysia")).toBe(true);
    expect(isServedSportCitySlug("padel-kuala-lumpur")).toBe(false);
    expect(isServedSportCitySlug("football-dubai")).toBe(false);
    expect(isServedSportCityHref("/futsal-kuala-lumpur")).toBe(true);
    expect(isServedSportCityHref("/sports/futsal")).toBe(false);
  });

  it("drops dead flat sport-city links and keeps hubs and other links", () => {
    const sports = ["futsal", "padel", "football"];
    expect(keepServedLink({ href: "/futsal-dubai" }, sports)).toBe(false);
    expect(keepServedLink({ href: "/futsal-kuala-lumpur" }, sports)).toBe(true);
    expect(keepServedLink({ href: "/sports/futsal" }, sports)).toBe(true);
    expect(keepServedLink({ href: "/blog/some-post" }, sports)).toBe(true);
  });
});
