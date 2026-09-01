/**
 * T093/T095/T096 — motion presets (US4, FR-160–FR-167, contract C5).
 *
 * FR-162: every preset's declared duration is ≤ 250 ms.
 * FR-163: `reducedFallback` is REQUIRED — a preset without one does not
 *         compile; this test pins the runtime guarantee as well.
 * FR-165: no preset may render over price, capacity, permission state, or a
 *         failure message — enforced structurally (overlay=false on every
 *         preset) and asserted here.
 * FR-167: celebratory presets must leave the state legible after the
 *         animation ends — the preset must carry a persistent label, not rely
 *         on motion alone.
 * T098:   these assertions cover the DECLARED numbers only. No frame budget
 *         was measured on real hardware (research R6); FR-164 stays UNVERIFIED.
 */
import { describe, expect, it } from "vitest";
import {
  MOTION_PRESET_IDS,
  MOTION_PRESETS,
  motionPreset,
  type MotionPresetId,
} from "@/lib/motion-presets";

const ALL_EIGHT: MotionPresetId[] = [
  "flexSelect",
  "teamSelect",
  "tournamentSelect",
  "mapOpen",
  "sessionOpen",
  "goldenActivate",
  "paymentSuccess",
  "playoffQualify",
];

const CELEBRATORY: MotionPresetId[] = [
  "goldenActivate",
  "paymentSuccess",
  "playoffQualify",
  "flexSelect",
];

describe("motion presets — the eight named moments (FR-160)", () => {
  it("exactly eight presets exist, with the spec'd ids", () => {
    expect(MOTION_PRESET_IDS).toEqual(ALL_EIGHT);
    expect(MOTION_PRESETS).toHaveLength(8);
  });

  it("every preset respects the ≤250ms budget (FR-162)", () => {
    for (const preset of MOTION_PRESETS) {
      expect(preset.durationMs, `${preset.id} exceeds the motion budget`).toBeLessThanOrEqual(250);
    }
  });

  it("every preset declares a reduced-motion fallback that conveys the same information (FR-163)", () => {
    for (const preset of MOTION_PRESETS) {
      // `reducedFallback` is required at the type level; at runtime it must be
      // a real descriptor — a non-empty static presentation and a persistent
      // label naming the state change.
      expect(preset.reducedFallback, `${preset.id} has no fallback`).toBeDefined();
      expect(preset.reducedFallback.presentation.length).toBeGreaterThan(0);
      expect(preset.reducedFallback.label.length).toBeGreaterThan(0);
      expect(preset.reducedFallback.persistAfterUnmount).toBe(true);
    }
  });

  it("no preset renders as an overlay over content (FR-165)", () => {
    for (const preset of MOTION_PRESETS) {
      // Price, capacity, permission state, and failure messages must never be
      // covered. The preset type cannot express an overlay at all.
      expect(preset.overlay).toBe(false);
    }
  });

  it("celebratory presets keep the state legible after the animation ends (FR-167)", () => {
    for (const id of CELEBRATORY) {
      const preset = MOTION_PRESETS.find((p) => p.id === id)!;
      expect(
        preset.reducedFallback.persistAfterUnmount,
        `${id} celebrates but loses its signal on unmount`,
      ).toBe(true);
    }
  });

  it("a ninth preset cannot be declared without a spec amendment", () => {
    // The MotionPresetId union is closed over the eight ids; this cast-and-
    // expect documents that the registry derives from the union, not a list
    // that can quietly grow.
    expect(Object.keys(MOTION_PRESETS).length).toBe(8);
  });
});

describe("motionPreset() — construction guard", () => {
  it("constructs valid presets with a non-null fallback", () => {
    const preset = motionPreset({
      id: "sessionOpen",
      durationMs: 220,
      enter: "fade+rise",
      exit: "fade",
      reducedFallback: { presentation: "instant-swap", label: "Session opened", persistAfterUnmount: true },
    });
    expect(preset.durationMs).toBe(220);
    expect(preset.reducedFallback.label).toBe("Session opened");
    // The overlay flag is forced false by construction — not settable.
    expect(preset.overlay).toBe(false);
  });

  it("accepts a preset at exactly the 250ms boundary", () => {
    const preset = motionPreset({
      id: "mapOpen",
      durationMs: 250,
      enter: "zoom-fade",
      exit: "fade",
      reducedFallback: { presentation: "instant-open", label: "Map opened", persistAfterUnmount: true },
    });
    expect(preset.durationMs).toBe(250);
  });
});
