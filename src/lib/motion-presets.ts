/**
 * Motion presets — the ONE motion vocabulary for the eight spec'd moments
 * (FR-160–FR-167, contract C5).
 *
 * `reducedFallback` is a REQUIRED, non-nullable field. A preset that omits it
 * does not compile. That is the whole mechanism: it converts "remember the
 * reduced-motion fallback" (FR-163) from a review comment into a type error.
 *
 * `overlay` is likewise fixed to `false` at the type level — FR-165 forbids
 * motion covering price, capacity, permission state, or a failure message, so
 * the registry cannot even express a covering preset.
 *
 * The fallbacks here are presentation DESCRIPTORS (what a reduced-motion user
 * must see), not animation timings. Callers map them onto their components.
 * T098 scope note: durations are the declared budget (≤250ms, FR-162). No
 * frame budget has been measured on real hardware (research R6) — FR-164
 * remains UNVERIFIED by design until the owner picks a device and method.
 */

export type MotionPresetId =
  | "flexSelect"
  | "teamSelect"
  | "tournamentSelect"
  | "mapOpen"
  | "sessionOpen"
  | "goldenActivate"
  | "paymentSuccess"
  | "playoffQualify";

/** What a reduced-motion user must be shown instead of the animation (FR-163). */
export type StaticPresentation = {
  /** The static presentation, named. e.g. "instant-swap", "badge-highlight". */
  presentation: string;
  /** A persistent label that conveys the same information as the motion. */
  label: string;
  /**
   * FR-167: the state change must remain legible after the animation ends and
   * on reload. Every preset persists its signal; a preset whose information
   * lives only in the motion is a silent state change (Principle V).
   */
  persistAfterUnmount: true;
};

export type MotionDefinition = string;

export type MotionPreset = {
  id: MotionPresetId;
  /** Declared duration budget. Asserted ≤ 250 by test (FR-162). */
  durationMs: number;
  enter: MotionDefinition;
  exit: MotionDefinition;
  reducedFallback: StaticPresentation;
  /** Fixed false — a covering preset is not expressible (FR-165). */
  overlay: false;
};

export type MotionPresetInput = Omit<MotionPreset, "overlay">;

export function motionPreset(input: MotionPresetInput): MotionPreset {
  return { ...input, overlay: false };
}

export const MOTION_PRESETS: readonly MotionPreset[] = [
  motionPreset({
    id: "flexSelect",
    durationMs: 220,
    enter: "scale 0.98→1 + emerald glow bloom on the selected gateway",
    exit: "fade-through, 120ms",
    // The selection is a permanent visual state (active tile styling), so a
    // reduced-motion user still sees exactly which gateway they chose.
    reducedFallback: {
      presentation: "instant selection highlight (active border + fill)",
      label: "Flex League selected",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "teamSelect",
    durationMs: 220,
    enter: "scale 0.98→1 + gold glow bloom on the selected gateway",
    exit: "fade-through, 120ms",
    reducedFallback: {
      presentation: "instant selection highlight (active border + fill)",
      label: "Team League selected",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "tournamentSelect",
    durationMs: 220,
    enter: "scale 0.98→1 + gold glow bloom on the selected gateway",
    exit: "fade-through, 120ms",
    reducedFallback: {
      presentation: "instant selection highlight (active border + fill)",
      label: "Tournament selected",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "mapOpen",
    durationMs: 250,
    enter: "opacity + 8px rise, tiles already interactive mid-transition",
    exit: "opacity, 140ms",
    // FR-162: the destination is interactive within the budget; input is never
    // blocked mid-animation. Reduced-motion users get the map at once.
    reducedFallback: {
      presentation: "map renders immediately, no transition",
      label: "Map opened",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "sessionOpen",
    durationMs: 220,
    enter: "opacity + card rise, content paints behind the transition",
    exit: "opacity, 140ms",
    reducedFallback: {
      presentation: "screen swaps instantly",
      label: "Session opened",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "goldenActivate",
    durationMs: 240,
    enter: "one-shot gold sheen sweep across the hero strip (GoldenHeroStrip)",
    exit: "none — the sheen ends on its own",
    // FR-167: the Golden badge itself is the persistent signal; the sheen is
    // decoration on top of an already-legible state.
    reducedFallback: {
      presentation: "static Golden badge (existing GoldenBadge reduced path)",
      label: "Session is Golden",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "paymentSuccess",
    durationMs: 250,
    enter: "check-scale 0→1 + emerald tint pulse on the confirmation card",
    exit: "opacity, 160ms",
    // FR-167: the payment status card remains on screen with its approved
    // state; the celebration must never be the only signal.
    reducedFallback: {
      presentation: "status card shows approved state instantly",
      label: "Payment approved",
      persistAfterUnmount: true,
    },
  }),
  motionPreset({
    id: "playoffQualify",
    durationMs: 250,
    enter: "bracket slot highlight + seed row gold underline",
    exit: "none — the highlight persists as state",
    reducedFallback: {
      presentation: "qualified slot highlighted statically in the bracket",
      label: "You qualified for the playoff",
      persistAfterUnmount: true,
    },
  }),
] as const;

export const MOTION_PRESET_IDS: readonly MotionPresetId[] = MOTION_PRESETS.map((p) => p.id);

export function motionPresetById(id: MotionPresetId): MotionPreset {
  const hit = MOTION_PRESETS.find((p) => p.id === id);
  if (!hit) throw new Error(`Unknown motion preset: ${id}`);
  return hit;
}
