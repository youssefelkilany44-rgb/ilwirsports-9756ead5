import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sheet = readFileSync("src/components/lineup/PickSpotSheet.tsx", "utf8");
const lineup = readFileSync("src/lib/i18n/domains/sessions-lineup.ts", "utf8");
const zh = readFileSync("src/lib/i18n-zh-overrides.ts", "utf8");

describe("PickSpotSheet refusal copy", () => {
  it("routes SLOT_UNKNOWN through the localised slotUnknown key", () => {
    expect(sheet).toContain('outcome.code === "SLOT_UNKNOWN"');
    expect(sheet).toContain('t("sessions.lineup.spot.slotUnknown")');
    expect(lineup).toContain(
      '"sessions.lineup.spot.slotUnknown": "That position is not on this pitch."',
    );
    expect(zh).toContain('"sessions.lineup.spot.slotUnknown"');
  });

  it("never surfaces a raw server message; other refusals use the generic key", () => {
    expect(sheet).not.toContain("setError(outcome.message");
    expect(sheet).toContain('t("sessions.lineup.spot.generic")');
    expect(lineup).toContain(
      '"sessions.lineup.spot.generic": "Something went wrong. Nothing changed."',
    );
  });
});
