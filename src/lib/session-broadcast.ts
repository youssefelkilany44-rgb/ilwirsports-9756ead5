/**
 * Pure decision + shaping helpers for the instant city session auto-broadcast
 * (the ILWIR+ "superpower"). Kept free of I/O so the tier gate, quiet-hours
 * window, audience shaping, and copy are all unit-testable without Supabase or
 * the notify stack. The server-side dispatch lives in session-broadcast.server.
 */
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";

/** KL quiet-hours window for unsolicited broadcasts: 22:00 → 08:00 (wraps midnight). */
export const BROADCAST_QUIET_START = "22:00";
export const BROADCAST_QUIET_END = "08:00";

/** Hard ceiling on a single city broadcast — guards cost and abuse. */
export const BROADCAST_AUDIENCE_CAP = 500;

/**
 * Per-recipient frequency cap — max session-broadcast pushes one user
 * receives in a rolling 24h window. A Plus host creating several sessions
 * in one day must not buzz the same city resident for every one of them;
 * the city ladder is proximity marketing, and at volume it trains people
 * to mute ILWIR (a deliverability risk, not just an annoyance).
 */
export const BROADCAST_RECIPIENT_DAY_CAP = 3;

export type RecentBroadcastHit = {
  userId: string;
  /** When the earlier broadcast row was written. Unparseable values are ignored (fail open). */
  sentAt: Date | string | number;
};

/**
 * Per-recipient frequency cap over an already deduped + host-excluded
 * candidate list (pure). Counts each candidate's earlier broadcast hits
 * inside the rolling 24h window ending at `now`; candidates at or over
 * `cap` are held back. Order-preserving — the audience cap slices the
 * allowed list first, so frequency, not position, decides who is held.
 */
export function applyBroadcastFrequencyCap(
  candidateIds: string[],
  recentHits: RecentBroadcastHit[],
  now: Date = new Date(),
  cap: number = BROADCAST_RECIPIENT_DAY_CAP,
): { allowed: string[]; capped: string[] } {
  if (cap <= 0) return { allowed: [], capped: [...candidateIds] };
  const windowStart = now.getTime() - 24 * 60 * 60_000;
  const hitsByUser = new Map<string, number>();
  for (const hit of recentHits) {
    const t = hit.sentAt instanceof Date ? hit.sentAt.getTime() : new Date(hit.sentAt).getTime();
    if (!Number.isFinite(t) || t < windowStart || t > now.getTime()) continue;
    hitsByUser.set(hit.userId, (hitsByUser.get(hit.userId) ?? 0) + 1);
  }
  const allowed: string[] = [];
  const capped: string[] = [];
  for (const id of candidateIds) {
    if ((hitsByUser.get(id) ?? 0) >= cap) capped.push(id);
    else allowed.push(id);
  }
  return { allowed, capped };
}

/**
 * Tier gate for the instant city auto-broadcast perk. Plus/Pro/Elite hosts —
 * and platform admins — broadcast; free hosts fall back to standard listing +
 * manual ShareSheet.
 */
export function canBroadcastSession(tier: MembershipTier, isAdmin = false): boolean {
  return isAdmin || hasPerk(tier, "broadcast.instantCity");
}

export type BroadcastDecision = "ok" | "tier" | "quiet_hours";

/**
 * Combined gate: tier permission AND not inside the KL quiet-hours window.
 * Pure — `now` and the tz are injectable for deterministic tests.
 */
export function broadcastDecision(
  tier: MembershipTier,
  isAdmin: boolean,
  now: Date,
  tz: string = QUIET_HOURS_TZ,
): BroadcastDecision {
  if (!canBroadcastSession(tier, isAdmin)) return "tier";
  if (isInQuietHours(BROADCAST_QUIET_START, BROADCAST_QUIET_END, now, tz)) return "quiet_hours";
  return "ok";
}

/**
 * Dedupe an audience, drop the host and any falsy id, and cap the size. Pure.
 * The cap is the last line of defence against a runaway city-wide send.
 */
export function filterBroadcastAudience(
  userIds: (string | null | undefined)[],
  hostId: string,
  cap: number = BROADCAST_AUDIENCE_CAP,
): string[] {
  const seen = new Set<string>();
  for (const id of userIds) {
    if (id && id !== hostId) seen.add(id);
  }
  return [...seen].slice(0, Math.max(0, cap));
}

/** Compose the push/email copy for a new-session broadcast. Pure. */
export function buildBroadcastMessage(session: {
  title?: string | null;
  city?: string | null;
  sportName?: string | null;
}): { title: string; body: string } {
  const where = session.city?.trim() || "your city";
  const what = session.sportName?.trim();
  return {
    title: what ? `New ${what} session in ${where}` : `New session in ${where}`,
    body: `${session.title?.trim() || "A new session"} just opened up near you — grab a spot before it fills.`,
  };
}

/** Audience tier for the broadcast ladder. Both tiers are city-scoped. */
export type BroadcastAudienceTier = "city_sport" | "city";

/**
 * Locality-bound fallback ladder (pure). Tier 1 (city + sport) → Tier 2
 * (city, any sport) → **nothing**.
 *
 * This used to carry a third "global" tier that fell back to arbitrary active
 * platform athletes so that no notification was ever dropped. That is why a
 * member in another state — or another country — received
 * "New session in <city> … just opened up near you" for a session they could
 * not physically attend. A broadcast that claims proximity to someone who is
 * not nearby is worse than sending nothing: it is untrue, it trains people to
 * mute ILWIR, and at volume it is a deliverability risk.
 *
 * So the ladder now FAILS CLOSED. No city match → no broadcast. The host still
 * gets a normal public listing and the manual ShareSheet; nothing is lost
 * except the false claim.
 */
export function selectBroadcastTier(tiers: {
  citySport: string[];
  city: string[];
}): { tier: BroadcastAudienceTier | null; candidates: string[] } {
  if (tiers.citySport.length > 0) return { tier: "city_sport", candidates: tiers.citySport };
  if (tiers.city.length > 0) return { tier: "city", candidates: tiers.city };
  return { tier: null, candidates: [] };
}

