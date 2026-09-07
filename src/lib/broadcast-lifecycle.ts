/**
 * Admin broadcast lifecycle — pure decision helpers for the announcement
 * flow in `src/lib/broadcasts.functions.ts`.
 *
 * Flow: create message → valid audience/channel → authoritative
 * `notification_campaigns` row → FCM + in-app queued as side effects
 * (via `enqueueMany` through the gated `enqueue_notification` RPC) →
 * delivery status on the row (`sent_count` / `skipped_count` / `error`).
 *
 * Kept free of I/O so audience validation and the status machine are
 * unit-testable without Supabase. Side-effect discipline: a fan-out
 * failure marks the campaign `failed` but never rolls back the
 * authoritative row — the row is the truth, the sends are best-effort.
 */

export type CampaignStatus = "draft" | "queued" | "sending" | "sent" | "failed" | "cancelled";

const TERMINAL: ReadonlySet<CampaignStatus> = new Set(["sent", "failed", "cancelled"]);

/** True once the campaign has reached an outcome that must never move again. */
export function isTerminalCampaignStatus(status: CampaignStatus): boolean {
  return TERMINAL.has(status);
}

/**
 * Whether the status machine allows `from → to`. Mirrors the guards baked
 * into the SQL in `broadcasts.functions.ts`:
 *   draft → queued (schedule / send-now) → sending (claimed) → sent | failed
 *   any non-terminal → cancelled
 * Terminal states accept no transition — a finished campaign is history,
 * and re-sending one would double-notify its audience.
 */
export function canTransitionCampaign(from: CampaignStatus, to: CampaignStatus): boolean {
  if (from === to) return false;
  if (isTerminalCampaignStatus(from)) return false;
  switch (to) {
    case "queued":
      return from === "draft" || from === "queued";
    case "sending":
      return from === "queued";
    case "sent":
    case "failed":
      return from === "sending";
    case "cancelled":
      return !isTerminalCampaignStatus(from);
    default:
      return false;
  }
}

export type BroadcastAudienceInput = {
  everyone?: boolean;
  onboardedOnly?: boolean;
  roles?: string[];
  sportIds?: string[];
};

/**
 * An announcement audience is valid only when it names its recipients
 * explicitly. An empty filter object (`{}`) resolves to EVERY profile in
 * the database — a mass blast behind an innocent-looking blank form — so
 * it is rejected here, before any authoritative row is written.
 */
export function validateBroadcastAudience(
  audience: BroadcastAudienceInput,
): { ok: true } | { ok: false; reason: string } {
  if (audience.everyone === true) return { ok: true };
  if (audience.onboardedOnly === true) return { ok: true };
  if (audience.roles?.length) return { ok: true };
  if (audience.sportIds?.length) return { ok: true };
  return {
    ok: false,
    reason:
      "Pick an audience first — everyone, onboarded, a role, or a sport. A blank audience would target every profile.",
  };
}
