import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Zero-maze guard: a screen a user can arrive at from outside the app (search,
 * a shared link, an email) must offer a way back into it. These are source
 * assertions rather than renders because the routes pull the whole session /
 * membership stack; the failure they catch is a deleted back affordance, which
 * is a text-level regression.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const STICKY = /sticky top-0/;

describe("public entry points expose a back route into the app", () => {
  const cases: Array<[string, string, string]> = [
    ["src/routes/blog.index.tsx", 'fallbackTo="/"', "Home"],
    ["src/routes/blog.$slug.tsx", 'fallbackTo="/blog"', "Blog"],
    ["src/routes/about.tsx", 'fallbackTo="/"', "Home"],
  ];

  for (const [path, fallback, label] of cases) {
    it(`${path} has a sticky BackButton to ${label}`, () => {
      const src = read(path);
      expect(src).toContain('from "@/components/navigation/BackButton"');
      expect(src).toContain("<BackButton");
      expect(src).toContain(fallback);
      expect(src).toMatch(STICKY);
    });
  }
});

describe("membership sub-flows return to the membership root", () => {
  for (const path of [
    "src/routes/membership.overview.tsx",
    "src/routes/membership.billing.tsx",
    "src/routes/membership.playbook.tsx",
  ]) {
    it(`${path} falls back to /membership, not a sibling tab`, () => {
      const src = read(path);
      expect(src).toContain('<BackButton fallbackTo="/membership"');
      expect(src).toMatch(STICKY);
    });
  }
});

describe("legal reader", () => {
  const src = read("src/components/legal/LegalReader.tsx");

  it("no longer hardcodes an authed settings route as 'back'", () => {
    // A guest arriving at /terms from search was sent into /settings/support.
    expect(src).not.toContain('to="/settings/support"');
  });

  it("uses the referrer-aware BackButton with a public fallback", () => {
    expect(src).toContain('<BackButton fallbackTo="/"');
  });
});

describe("article reader keeps crawlable breadcrumbs", () => {
  const src = read("src/routes/blog.$slug.tsx");

  it("still renders real anchors to Home and Blog", () => {
    // BackButton is a <button>; crawlers cannot follow it. Removing these
    // anchors would silently drop internal links from every article.
    expect(src).toContain('<Link to="/"');
    expect(src).toContain('<Link to="/blog"');
  });
});

describe("settings sub-pages already had back nav — no duplicate affordance", () => {
  it("PrivacyChoicePage keeps its single back link to the privacy root", () => {
    const src = read("src/components/settings/PrivacyChoicePage.tsx");
    expect(src).toContain('to="/settings/privacy"');
    expect(src).not.toContain("<BackButton");
  });

  it("SettingsCategoryShell keeps its single back link to /settings", () => {
    const src = read("src/components/settings/SettingsCategoryShell.tsx");
    expect(src).toContain('to="/settings"');
    expect(src).not.toContain("<BackButton");
  });

  it("the legacy notification-preferences route stays a pure redirect", () => {
    const src = read("src/routes/settings.notification-preferences.tsx");
    expect(src).toContain("redirect({ to: \"/settings/notifications\" })");
    expect(src).toContain("component: () => null");
  });
});
