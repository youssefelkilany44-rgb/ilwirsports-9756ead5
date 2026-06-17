/**
 * Regression — sport hub routes must keep working internal links to
 * sessions, clubs and articles for both $sport and $city variants.
 * Catches accidental removal of cross-linking that would orphan the hub.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const sportSrc = readFileSync("src/routes/sports.$sport.tsx", "utf-8");
const citySrc = readFileSync("src/routes/sports.$sport.$city.tsx", "utf-8");

describe("/sports/$sport internal links", () => {
  it("links to sessions", () => {
    expect(sportSrc).toMatch(/to=\{[^}]*\/session/);
  });
  it("links to clubs", () => {
    expect(sportSrc).toContain('to="/club/$clubId"');
  });
  it("links to articles (blog)", () => {
    expect(sportSrc).toContain('to="/blog/$slug"');
  });
  it("links to city hubs", () => {
    expect(sportSrc).toContain('to="/sports/$sport/$city"');
  });
});

describe("/sports/$sport/$city internal links", () => {
  it("links to sessions", () => {
    expect(citySrc).toMatch(/to=\{[^}]*\/session/);
  });
  it("links to clubs", () => {
    expect(citySrc).toContain('to="/club/$clubId"');
  });
  it("links to articles (blog)", () => {
    expect(citySrc).toContain('to="/blog/$slug"');
  });
  it("breadcrumbs back to parent sport hub", () => {
    expect(citySrc).toContain('to="/sports/$sport"');
  });
});
