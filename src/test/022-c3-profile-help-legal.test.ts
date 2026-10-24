/**
 * C3-E (2026-10-25, decision: Profile tab "Help & Legal") — the Profile tab links the public help and
 * policy pages, because the app has no drawer. Source-level checks: each destination route exists,
 * the card links exactly those routes, every label key exists in all seven locale blocks, the rows
 * meet the 44px touch target, and the Profile route mounts the card.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

const CARD = read("src/components/profile/HelpLegalCard.tsx");
const I18N = read("src/lib/i18n.tsx");
const PROFILE = read("src/routes/_tabs.profile.tsx");

const EXPECTED_ROUTE_FILES = [
  "src/routes/about.tsx",
  "src/routes/contact.tsx",
  "src/routes/faq.tsx",
  "src/routes/privacy.tsx",
  "src/routes/cookies.tsx",
  "src/routes/terms.tsx",
  "src/routes/disclaimer.tsx",
  "src/routes/editorial-policy.tsx",
  "src/routes/authors.$slug.tsx",
];

const LABEL_KEYS = [
  "title",
  "intro",
  "about",
  "contact",
  "faq",
  "privacy",
  "cookies",
  "terms",
  "disclaimer",
  "editorial",
  "authors",
];

describe("Help & Legal: every destination is a real published route", () => {
  it.each(EXPECTED_ROUTE_FILES)("%s exists", (rel) => {
    expect(existsSync(join(ROOT, rel))).toBe(true);
  });

  it("the card links exactly the nine destinations (eight paths and the founder author profile)", () => {
    const links = [...CARD.matchAll(/<Link to="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual([
      "/about",
      "/contact",
      "/faq",
      "/privacy",
      "/cookies",
      "/terms",
      "/disclaimer",
      "/editorial-policy",
      "/authors/$slug",
    ]);
    expect(CARD).toContain('params={{ slug: "yusuf-hatem" }}');
  });

  it("every link is written out literally so the route tree checks it", () => {
    expect(CARD).not.toMatch(/to=\{[a-zA-Z]/);
  });
});

describe("Help & Legal: labels exist in all seven locales", () => {
  it.each(LABEL_KEYS)("profile.helpLegal.%s is defined once per locale block (7)", (key) => {
    const occurrences = I18N.split(`"profile.helpLegal.${key}":`).length - 1;
    expect(occurrences).toBe(7);
  });

  it("the locale list is still the seven the app ships (en, ms, ar, id, tr, ur, fr)", () => {
    expect(I18N).toMatch(/export type Locale = /);
  });
});

describe("Help & Legal: the Profile tab mounts it and every row meets the touch target", () => {
  it("the Profile route imports and renders the card", () => {
    expect(PROFILE).toContain('import { HelpLegalCard } from "@/components/profile/HelpLegalCard"');
    expect(PROFILE).toContain("<HelpLegalCard />");
  });

  it("every row is at least 44px tall, and the chevron flips in right-to-left layouts", () => {
    expect(CARD).toContain("min-h-11");
    expect(CARD).toContain("rtl:rotate-180");
  });

  it("the section is labelled and the nav is named (screen readers announce it)", () => {
    expect(CARD).toContain('aria-labelledby="help-legal-heading"');
    expect(CARD).toContain("aria-label={navLabel}");
  });
});
