import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseSplitHalvesCardTiers } from "@/hooks/use-session-split-halves-card-prices";

describe("A102 seven owner annotations — simple premium tier prices and admin gating", () => {
  it("shows package labels and exact MYR cents for 1H / 2H / full", () => {
    expect(parseSplitHalvesCardTiers(3,{"1":700,"2":1300,"3":1800})).toEqual([
      {halves:1,label:"1H",cents:700},
      {halves:2,label:"2H",cents:1300},
      {halves:3,label:"FULL",cents:1800},
    ]);
  });
  it("filters invalid prices instead of showing bogus zero or undefined amounts", () => {
    expect(parseSplitHalvesCardTiers(3,{"1":"700","2":-2,"3":1800})).toEqual([]);
    expect(parseSplitHalvesCardTiers(3,{"1":700,"3":1800})).toEqual([]);
    expect(parseSplitHalvesCardTiers(5,{"1":700})).toEqual([]);
  });
  it("admin flag defaults OFF and is excluded from bulk module toggles", () => {
    const src = readFileSync("src/lib/feature-flags.tsx","utf8");
    const admin = readFileSync("src/routes/admin.features.tsx","utf8");
    expect(src).toContain('"clubs_may_create_leagues", "split_halves_hosting"');
    expect(src).toMatch(/DEFAULTS\.split_halves_hosting = \{[\s\S]*?enabled: false/);
    expect(admin).toContain('split_halves_hosting: {');
  });
  it("badge feed does not request participant IDs for guests or normal sessions", () => {
    const hook = readFileSync("src/hooks/use-session-split-halves-badges.ts","utf8");
    const pitch = readFileSync("src/components/lineup/LineupPitch.tsx","utf8");
    expect(hook).toContain('enabled: SPLIT_HALVES_RELEASE_ENABLED && !!viewerId');
    expect(pitch).toContain('!anonymous && halvesBadges?.[spot.userId]');
    expect(pitch).toContain('data-split-halves-badge');
  });
  it("puts the tier price selector next to the selected position and confirm button", () => {
    const sheet = readFileSync("src/components/lineup/PickSpotSheet.tsx","utf8");
    const question = sheet.indexOf("sessions.lineup.spot.takeQuestion");
    const pickerAfterQuestion = sheet.indexOf("<SplitHalvesPlayerPicker",question);
    const confirmAfterPicker = sheet.indexOf("onClick={() => void confirm()}",pickerAfterQuestion);
    expect(question).toBeGreaterThan(-1);
    expect(pickerAfterQuestion).toBeGreaterThan(question);
    expect(confirmAfterPicker).toBeGreaterThan(pickerAfterQuestion);
  });
  it("edit host service does not execute while release gate is OFF", () => {
    const src = readFileSync("src/lib/sessions/split-halves-edit.server.ts","utf8");
    expect(src).toContain('if (!SPLIT_HALVES_RELEASE_ENABLED)');
    expect(src).toContain('SPLIT_HALVES_NOT_RELEASED');
    expect(src).toContain('issueSplitHalvesAttestation');
  });
});
