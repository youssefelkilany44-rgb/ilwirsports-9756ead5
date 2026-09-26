import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const source = (path: string) => readFileSync(`src/${path}`, "utf8");
describe("sports catalogue consumer wiring", () => {
  it.each(["_tabs.sessions", "sessions.map", "sessions.new", "clubs.new"])("%s preserves allowed-only selection through the shared hook", (name) => {
    const text = source(`routes/${name}.tsx`);
    expect(text).toContain("useSportsCatalog({ allowedOnly: true })");
    expect(text).not.toContain('.from("sports")');
  });
  it("keeps settings and preference editing on the full public catalogue", () => {
    expect(source("routes/settings.sports.tsx")).toContain("return useSportsCatalog();");
    expect(source("components/home/DiscoveryPrefsSheet.tsx")).toContain("useSportsCatalog({ enabled: open, localErrors: true })");
  });
  it("retains the fresh submission-time sport mapping for onboarding writes", () => {
    const onboarding = source("routes/onboarding.tsx");
    expect(onboarding).toContain('.from("sports")');
    expect(onboarding).toContain('.in("name", picked.sports)');
    expect(onboarding).not.toContain("useSportsCatalog");
  });
});
