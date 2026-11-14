/** A106: a legacy flat fee is not the price of an opted-in Split-Halves
 * session. Keep it hidden until authoritative per-session config is resolved.
 * Never infer enabled mode merely from sport or a nonzero legacy fee.
 */
import { SPLIT_HALVES_RELEASE_ENABLED, splitHalvesAllowedSport } from "@/lib/sessions/split-halves";

export type CardFeeMode = "flat" | "checking" | "split" | "unavailable";

export function resolveCardFeeMode(args: {
  sportName: string | null | undefined;
  isPending: boolean;
  isError: boolean;
  tiers: readonly unknown[] | null | undefined;
}): CardFeeMode {
  if (!SPLIT_HALVES_RELEASE_ENABLED || !splitHalvesAllowedSport(args.sportName)) return "flat";
  if (args.isPending) return "checking";
  if (args.isError) return "unavailable";
  // null means the session has NO split config, so its flat fee remains real.
  if (args.tiers === null || args.tiers === undefined) return "flat";
  // An existing invalid/incomplete package config is NOT permission to display
  // the legacy flat price as if it represented all options.
  return args.tiers.length > 0 ? "split" : "unavailable";
}
