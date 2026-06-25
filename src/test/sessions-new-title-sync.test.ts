import { describe, it, expect } from "vitest";
import { SPORT_META } from "@/lib/allowed-sports";

/**
 * Pure reducer that mirrors the sport-change effect in
 * `src/routes/sessions.new.tsx`. Keeping the rule in a tested function
 * documents the contract: title auto-syncs to the sport's first seed unless
 * the user has explicitly locked it, and the previous title is preserved
 * so an Undo affordance can revert.
 */
export function applySportChange(
  form: { title: string; title_locked: boolean; title_prev: string | null },
  sportName: keyof typeof SPORT_META,
) {
  const meta = SPORT_META[sportName];
  if (!meta) return form;
  if (form.title_locked) return form;
  return {
    ...form,
    title_prev: form.title,
    title: meta.titleSeeds[0],
  };
}

const baseSport = Object.keys(SPORT_META)[0] as keyof typeof SPORT_META;
const nextSport = Object.keys(SPORT_META)[1] as keyof typeof SPORT_META;

describe("session title auto-sync on sport change", () => {
  it("auto-updates title to the sport's first seed when not locked", () => {
    const result = applySportChange(
      { title: "", title_locked: false, title_prev: null },
      baseSport,
    );
    expect(result.title).toBe(SPORT_META[baseSport].titleSeeds[0]);
  });

  it("preserves the previous title in title_prev so Undo can revert", () => {
    const result = applySportChange(
      { title: "My custom name", title_locked: false, title_prev: null },
      nextSport,
    );
    expect(result.title_prev).toBe("My custom name");
    expect(result.title).toBe(SPORT_META[nextSport].titleSeeds[0]);
  });

  it("does NOT overwrite the title when title_locked is true", () => {
    const result = applySportChange(
      { title: "Keep me", title_locked: true, title_prev: null },
      nextSport,
    );
    expect(result.title).toBe("Keep me");
    expect(result.title_prev).toBeNull();
  });

  it("Undo restores the previous title", () => {
    const afterChange = applySportChange(
      { title: "Original", title_locked: false, title_prev: null },
      nextSport,
    );
    // Undo: swap title back to title_prev.
    const undone = {
      ...afterChange,
      title: afterChange.title_prev ?? "",
      title_prev: null,
    };
    expect(undone.title).toBe("Original");
    expect(undone.title_prev).toBeNull();
  });
});
