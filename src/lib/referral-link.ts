import { APP_ORIGIN } from "@/lib/routes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Canonical membership-referral link consumed by ReferralBridge on the app root. */
export function buildReferralInviteUrl(userId: string): string | null {
  if (!UUID_RE.test(userId)) return null;
  return `${APP_ORIGIN}/?ref=${encodeURIComponent(userId)}`;
}
