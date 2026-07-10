/**
 * Snapshot tests for the walkthrough guide dictionary — verifies that
 * title / intro / steps / destination stay stable for every supported
 * locale and alias id. If a translation changes, the snapshot must be
 * intentionally updated.
 */
import { describe, it, expect } from "vitest";
import {
  WALKTHROUGH_IDS,
  getGuide,
} from "@/lib/ask-ilwir/walkthrough-guides";

const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;

describe("walkthrough guide snapshots", () => {
  for (const locale of LOCALES) {
    it(`matches snapshot for locale ${locale}`, () => {
      const dump = Object.fromEntries(
        WALKTHROUGH_IDS.map((id) => [id, getGuide(id, locale)]),
      );
      expect(dump).toMatchSnapshot();
    });
  }

  it("alias ids resolve to the same guide shape as canonical ids (EN)", () => {
    const aliases = ["sessions", "profile", "deen", "store"] as const;
    const snapshot = Object.fromEntries(
      aliases.map((a) => [a, getGuide(a, "en")]),
    );
    expect(snapshot).toMatchSnapshot();
  });

  it("step count is stable per id across locales (fallback to EN)", () => {
    const shape = Object.fromEntries(
      WALKTHROUGH_IDS.map((id) => [id, getGuide(id, "en")!.steps.length]),
    );
    for (const loc of LOCALES) {
      for (const id of WALKTHROUGH_IDS) {
        expect(getGuide(id, loc)!.steps.length).toBe(shape[id]);
      }
    }
  });
});
