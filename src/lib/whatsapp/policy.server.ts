/**
 * 026 T052 — the WhatsApp send decision, with no I/O.
 *
 * Every gate is evaluated here so the dispatcher never reimplements one. A
 * message goes out only when all four hold:
 *
 *   1. the `whatsapp_review_links` capability is on (default OFF);
 *   2. the WhatsApp Business connector is configured on the server;
 *   3. this player opted in (a stored `whatsapp_preferences.opted_in = true`);
 *   4. the month's send count is still under the cap.
 *
 * Order matters: the first failing gate names the fallback reason the caller
 * records, so the reasons read from "nothing is set up" outward to "this
 * particular player". A blocked send is never an error — the player still gets
 * push and email, which is why the result is a reason and not a throw.
 *
 * Server-only by filename: it reads process env.
 */
import { whatsappReviewLinksEnabled } from "@/lib/capability-flags";

/** Sends allowed per calendar month across every recipient. */
export const DEFAULT_WHATSAPP_MONTHLY_CAP = 950;

export type WhatsAppBlockReason = "flag_off" | "not_configured" | "not_opted_in" | "cap_reached";

export type WhatsAppPolicyDecision =
  | { allowed: true }
  | { allowed: false; reason: WhatsAppBlockReason };

export type WhatsAppPolicyInput = {
  flagEnabled: boolean;
  connectorConfigured: boolean;
  optedIn: boolean;
  sentThisMonth: number;
  monthlyCap: number;
};

export function evaluateWhatsAppPolicy(input: WhatsAppPolicyInput): WhatsAppPolicyDecision {
  if (!input.flagEnabled) return { allowed: false, reason: "flag_off" };
  if (!input.connectorConfigured) return { allowed: false, reason: "not_configured" };
  if (!input.optedIn) return { allowed: false, reason: "not_opted_in" };
  if (input.sentThisMonth >= input.monthlyCap) return { allowed: false, reason: "cap_reached" };
  return { allowed: true };
}

/**
 * A missing, unparsable or non-positive cap falls back to the default rather
 * than to "unlimited" — a typo must never remove the ceiling.
 */
export function parseWhatsAppMonthlyCap(raw: string | undefined | null): number {
  if (raw === undefined || raw === null || raw.trim() === "") return DEFAULT_WHATSAPP_MONTHLY_CAP;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_WHATSAPP_MONTHLY_CAP;
  return Math.floor(parsed);
}

export function whatsappMonthlyCap(): number {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return parseWhatsAppMonthlyCap(env?.WHATSAPP_MONTHLY_CAP);
}

/** The market is Malaysia and MYT has no DST, so the month boundary is a fixed offset. */
const MARKET_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * The first instant of the current market month, as an ISO string. The cap is a
 * monthly allowance, so it resets at 00:00 MYT on the 1st — not at the UTC
 * boundary, which would split a Malaysian evening across two months.
 */
export function whatsappMonthStart(now: Date): string {
  const shifted = new Date(now.getTime() + MARKET_OFFSET_MS);
  const startOfMonthUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1);
  return new Date(startOfMonthUtc - MARKET_OFFSET_MS).toISOString();
}

export function whatsappFlagEnabled(): boolean {
  return whatsappReviewLinksEnabled();
}
