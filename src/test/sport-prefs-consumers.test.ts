import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(`src/${path}`, "utf8");

// Wiring guards supplement the mounted hook/sheet tests; they are not browser proof.
describe("personal preference consumer wiring", () => {
  it("Home scopes both personalized queries and never revives feed-embedded preferences", () => {
    const home = source("routes/_tabs.index.tsx");
    expect(home).toContain('queryKey: ["discovery-feed", actor, lat, lng, area]');
    expect(home).toContain('queryKey: ["discovery-ai", actor, candidateKey]');
    expect(home).toContain("readForSessionActor(actor, () => fetchFeed");
    expect(home).toContain("readForSessionActor(actor, () => fetchAi");
    expect(home).toContain("const effectivePrefs = prefsData?.prefs ?? null;");
    expect(home).not.toContain("prefsData?.prefs ?? data?.prefs");
  });

  it("onboarding seeds only an acknowledged write for the unchanged actor", () => {
    const onboarding = source("routes/onboarding.tsx");
    expect(onboarding).toContain("if (!uspErr && getClientUserId() === userId) qc.setQueryData(sportPrefsKey(userId)");
    expect(onboarding).toContain("actorId: userId,");
    expect(onboarding).not.toContain('qc.setQueryData(["my-sport-prefs"]');
  });
});
