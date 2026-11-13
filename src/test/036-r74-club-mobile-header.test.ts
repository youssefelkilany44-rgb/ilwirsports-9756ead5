import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (relative: string) => readFileSync(resolve(process.cwd(), relative), "utf8");

describe("Spec036 R74 — owner screenshots: no hidden club header or tabs at 491px", () => {
  it("separates title, identity and actions from artwork using an opaque card", () => {
    const code = source("src/components/clubs/detail/ClubHeader.tsx");
    expect(code).toContain('data-testid="club-hero-information"');
    expect(code).toContain("relative z-10 mx-4 -mt-5 rounded-3xl");
    expect(code).toContain("bg-background px-4 pb-4 pt-4");
    expect(code).not.toContain('hasBanner ? "-mt-12" : "mt-2"');
    expect(code).toContain('<h1 className="font-display');
    expect(code).toContain("ClubPrimaryAction");
    expect(code).toContain("club.banner_url");
  });
  it("renders every mobile tab on wrapped rows instead of clipping About", () => {
    const code = source("src/routes/clubs.$clubId.tsx");
    expect(code).toContain('aria-label="Club sections"');
    expect(code).toContain("flex flex-wrap gap-2");
    expect(code).toContain("sm:flex-nowrap sm:overflow-x-auto");
    expect(code).not.toContain("Swipe tabs to view more club sections");
    expect(code).toContain("min-h-11 shrink-0 whitespace-nowrap");
    expect(code).toContain("aria-selected={tab === t}");
    expect(code).toContain('role="tabpanel"');
    expect(code).toContain("buttons[next]?.focus()");
  });
  it("preserves authenticated club ownership gates and working join actions", () => {
    const code = source("src/components/clubs/detail/ClubHeader.tsx");
    expect(code).toContain("canManageClub(authority)");
    expect(code).toContain("onToggleMembership={onToggleMembership}");
    expect(code).toContain("onRequestOpen={onRequestOpen}");
    expect(code).toContain("onFeeSheetOpen={onFeeSheetOpen}");
    expect(code).toContain("ClubShareSheet");
  });
});
