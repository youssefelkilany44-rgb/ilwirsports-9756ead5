/**
 * Spec 036 A102 — optional split-halves configuration for Football/Futsal
 * sessions. Staff availability and each session's opt-in remain independent.
 *
 * IMPORTANT: Prices are MYR integer cents, and the per-segment minutes are a
 * descriptive note only. Never derive start_at/end_at from this configuration.
 */
import { z } from "zod";

export const SPLIT_HALVES_COUNTS = [2, 3, 4] as const;
// Production PostgreSQL A102 configuration + QR-attestation migrations were
// applied and live privilege-checked on 2026-11-14. This code can now read
// and honor actual per-session mode; staff policy 'split_halves_hosting' is
// still OFF by default and controls whether hosts see the new opt-in.
// The individual session toggle also defaults OFF; old sessions are untouched.
export const SPLIT_HALVES_RELEASE_ENABLED = true as const;

export const splitHalvesTierSchema = z.object({
  halves: z.number().int().min(1).max(4),
  price_cents: z.number().int().min(0).max(100_000),
}).strict();

export const splitHalvesConfigSchema = z.object({
  enabled: z.literal(true),
  halves_count: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  segment_minutes_note: z.number().int().min(1).max(120).nullable().default(null),
  tiers: z.array(splitHalvesTierSchema).min(1).max(4),
  currency: z.literal("MYR"),
}).strict().superRefine((value, ctx) => {
  const present = new Set<number>();
  for (const [index, tier] of value.tiers.entries()) {
    if (tier.halves > value.halves_count) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tiers", index, "halves"],
        message: "A package cannot exceed the match segment count.",
      });
    }
    if (present.has(tier.halves)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["tiers", index, "halves"],
        message: "Each segment package must appear only once.",
      });
    }
    present.add(tier.halves);
  }
  if (!present.has(value.halves_count)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["tiers"],
      message: "The full-match package must be offered.",
    });
  }
});

export type SplitHalvesConfig = z.infer<typeof splitHalvesConfigSchema>;
export type SplitHalvesTier = z.infer<typeof splitHalvesTierSchema>;

export function splitHalvesAllowedSport(sportName: unknown): boolean {
  const name = typeof sportName === "string" ? sportName.trim().toLowerCase() : "";
  return name === "football" || name === "futsal";
}

/** The existing paid/free lifecycle cannot handle mixed package fee classes.
 * Keep drafts editable while prices are being entered, then reject the mix
 * before publishing or updating any session or certificate. */
export function splitHalvesHasMixedPaymentClasses(
  config: Pick<SplitHalvesConfig, "tiers">,
): boolean {
  return config.tiers.some((t) => t.price_cents === 0) &&
    config.tiers.some((t) => t.price_cents > 0);
}

/** One-tap free preset; preserves the offered 1H/2H/FULL packages and timing.
 * Returns a new validated config without mutating a saved paid-price draft. */
export function makeSplitHalvesFree(config: SplitHalvesConfig): SplitHalvesConfig {
  const parsed = splitHalvesConfigSchema.parse(config);
  return splitHalvesConfigSchema.parse({
    ...parsed,
    tiers: parsed.tiers.map((tier) => ({ ...tier, price_cents: 0 })),
  });
}

/**
 * Validation is by canonical database sport name on the server, never a free
 * text label from the client. OFF/null means no feature and preserves legacy.
 */
export function parseSplitHalvesForSport(sportName: unknown, input: unknown):
  SplitHalvesConfig | null {
  if (input == null || input === false) return null;
  if (!splitHalvesAllowedSport(sportName)) {
    throw new Error("Split-Halves mode is only available for Football and Futsal.");
  }
  return splitHalvesConfigSchema.parse(input);
}

export function splitHalvesPriceForChoice(
  config: SplitHalvesConfig,
  selectedHalves: number,
): number {
  const parsed = splitHalvesConfigSchema.parse(config);
  if (!Number.isInteger(selectedHalves)) throw new Error("Choose a valid number of halves.");
  const tier = parsed.tiers.find((t) => t.halves === selectedHalves);
  if (!tier) throw new Error("The selected package is not available.");
  return tier.price_cents;
}

export function splitHalvesTierLabel(halves: number, matchHalves: number): string {
  if (!Number.isInteger(matchHalves) || matchHalves < 2 || matchHalves > 4
    || !Number.isInteger(halves) || halves < 1 || halves > matchHalves) {
    throw new Error("Invalid split-halves package.");
  }
  return halves === matchHalves ? "FULL" : `${halves}H`;
}

export function splitHalvesPriceSummary(config: SplitHalvesConfig): string {
  const parsed = splitHalvesConfigSchema.parse(config);
  return [...parsed.tiers]
    .sort((a, b) => a.halves - b.halves)
    .map((tier) => `${splitHalvesTierLabel(tier.halves, parsed.halves_count)} RM${(tier.price_cents / 100).toFixed(2)}`)
    .join(" · ");
}

/**
 * F62: a package ladder and a session window must not contradict each other.
 *
 * `halves_count` is the number of segments and the last package is labelled FULL, so the ladder
 * promises `halves_count` segments of `segment_minutes_note` minutes each. When that product is
 * longer than the session itself, FULL is selling time the session does not have: 3 segments of
 * 45 minutes inside a 90-minute session is 135 minutes of football sold in 90.
 *
 * Deliberately NOT inside `splitHalvesConfigSchema`. That schema also parses the row already
 * stored, so a session saved before this check existed would fail as
 * SPLIT_HALVES_BAD_PERSISTED_CONFIG on load and its host could not open the panel to fix it.
 * The window is not part of the config either, so the schema never sees it. Save paths call this;
 * read paths must not.
 *
 * Returns null when the ladder fits, or one sentence naming both numbers when it does not.
 */
export function splitHalvesSegmentsExceedWindow(
  config: Pick<SplitHalvesConfig, "halves_count" | "segment_minutes_note">,
  windowMinutes: number,
): string | null {
  const note = config.segment_minutes_note;
  if (note == null) return null;
  if (!Number.isFinite(windowMinutes) || windowMinutes <= 0) return null;
  const promised = config.halves_count * note;
  if (promised <= windowMinutes) return null;
  return (
    `These packages do not fit this session: ${config.halves_count} segments of ${note} minutes ` +
    `is ${promised} minutes, but the session is ${Math.round(windowMinutes)} minutes. ` +
    `Shorten the segments, offer fewer of them, or lengthen the session.`
  );
}

/** Minutes between a session's start and end, or 0 when either is missing or out of order. */
export function sessionWindowMinutes(
  startAt: string | null | undefined,
  endAt: string | null | undefined,
): number {
  const start = startAt ? Date.parse(startAt) : NaN;
  const end = endAt ? Date.parse(endAt) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return (end - start) / 60_000;
}

export function initialSplitHalvesDraft(halvesCount: 2 | 3 | 4 = 3): SplitHalvesConfig {
  return splitHalvesConfigSchema.parse({
    enabled: true,
    halves_count: halvesCount,
    segment_minutes_note: 25,
    currency: "MYR",
    // Defaults are examples only; the host must explicitly confirm pricing.
    tiers: Array.from({ length: halvesCount }, (_, i) => ({
      halves: i + 1,
      price_cents: 0,
    })),
  });
}

export function withSplitHalvesCount(
  current: SplitHalvesConfig,
  halvesCount: 2 | 3 | 4,
): SplitHalvesConfig {
  const prior = splitHalvesConfigSchema.parse(current);
  const tiers = Array.from({ length: halvesCount }, (_, i) => ({
    halves: i + 1,
    price_cents: prior.tiers.find((tier) => tier.halves === i + 1)?.price_cents ?? 0,
  }));
  return splitHalvesConfigSchema.parse({
    ...prior,
    halves_count: halvesCount,
    tiers,
  });
}
