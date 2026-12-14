/**
 * Env flags for the AI paths, in one place with one set of rules.
 *
 * The owner's rule is that this app never spends Lovable AI credits, so every
 * path that could reach the AI gateway must be an explicit opt-in rather than
 * "the key happens to be set". Default OFF everywhere: absent, empty, "false",
 * "0", "off", "no" and anything else that is not an explicit yes mean off, so a
 * typo cannot turn spending on.
 */
export const RECEIPT_AI_FLAG = "RECEIPT_AI_ANALYSIS_ENABLED";
export const AI_RECOMMENDATIONS_FLAG = "AI_RECOMMENDATIONS_ENABLED";

const TRUTHY = ["true", "1", "yes", "on"];

export function envFlagEnabled(
  name: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env[name];
  if (!raw) return false;
  return TRUTHY.includes(raw.trim().toLowerCase());
}

/** Receipt OCR + tamper forensics. Fires on every receipt upload. */
export function receiptAiAnalysisEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return envFlagEnabled(RECEIPT_AI_FLAG, env);
}

/**
 * AI re-ranking of the home tab's recommendation rail. Off means the rail is
 * ranked locally by `rankRecommendations` and captioned by
 * `deterministicReason` — same order, plainer words, no call.
 */
export function aiRecommendationsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return envFlagEnabled(AI_RECOMMENDATIONS_FLAG, env);
}
