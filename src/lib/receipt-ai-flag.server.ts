/**
 * Whether the AI receipt reader is allowed to run at all.
 *
 * The owner's rule is that this app never spends Lovable AI credits. The
 * receipt OCR path fires by itself on every receipt upload (including the
 * league registration flow), so it is the one place where a stray
 * `LOVABLE_API_KEY` would cost money with nobody pressing anything.
 *
 * Default OFF. Absent, empty, "false", "0", "off" and "no" all mean off; only
 * an explicit "true"/"1"/"yes"/"on" turns it back on. When it is off the
 * analysis path behaves exactly as it does when the gateway key is missing:
 * the receipt stays for a host to read by hand, and nothing reaches the
 * network.
 */
export const RECEIPT_AI_FLAG = "RECEIPT_AI_ANALYSIS_ENABLED";

export function receiptAiAnalysisEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env[RECEIPT_AI_FLAG];
  if (!raw) return false;
  return ["true", "1", "yes", "on"].includes(raw.trim().toLowerCase());
}
