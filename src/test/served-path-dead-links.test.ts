import { describe, it, expect } from "vitest";
import { isServedPath, keepServedLink } from "@/lib/served-sport-city";

/**
 * The 29 dead internal links site-checks found on 14 Dec 2026 came from two
 * builders that assumed a page exists: sportCityPath's non-Malaysia shape
 * (/sports/<sport>/<cc>/<city>) and a landing page slugifying its own label
 * into /sports-<city>. Both now go through isServedPath.
 */
describe("isServedPath drops hrefs whose route does not exist", () => {
  it("rejects the three-segment sports shape sportCityPath emits for other countries", () => {
    for (const href of [
      "/sports/basketball/sg/singapore",
      "/sports/pickleball/sg/singapore",
      "/sports/football/id/jakarta",
      "/sports/futsal/id/bandung",
      "/sports/padel/id/surabaya",
    ]) {
      expect(isServedPath(href)).toBe(false);
    }
  });

  it("rejects flat slugs that have no route file", () => {
    expect(isServedPath("/sports-petaling-jaya")).toBe(false);
    expect(isServedPath("/sports-shah-alam")).toBe(false);
  });

  it("keeps the sport hubs and the city hubs that do have route files", () => {
    expect(isServedPath("/sports/football")).toBe(true);
    expect(isServedPath("/sports/football/kuala-lumpur")).toBe(true);
    expect(isServedPath("/futsal-kuala-lumpur")).toBe(true);
    expect(isServedPath("/badminton-petaling-jaya")).toBe(true);
  });

  it("keeps every other shape: nested pages, hubs, queries, external", () => {
    for (const href of [
      "/blog/how-to-run-split-halves-social-football",
      "/sports-malaysia",
      "/muslim-sports-app",
      "/discover?city=Kuala%20Lumpur&sport=football",
      "/product/5-in-1-football-set",
      "/",
      "https://ilwirsports.app/sports/football",
    ]) {
      expect(isServedPath(href)).toBe(true);
    }
  });

  it("keepServedLink now drops both dead shapes", () => {
    const sports = ["football", "basketball"];
    expect(keepServedLink({ href: "/sports/basketball/sg/singapore" }, sports)).toBe(false);
    expect(keepServedLink({ href: "/sports-petaling-jaya" }, sports)).toBe(false);
    expect(keepServedLink({ href: "/sports/football/kuala-lumpur" }, sports)).toBe(true);
    expect(keepServedLink({ href: "/blog/some-post" }, sports)).toBe(true);
  });
});
