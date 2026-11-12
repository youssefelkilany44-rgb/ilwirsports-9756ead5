/**
 * Public-only, aggregate matchday facts for the session review article.
 * Never exposes nonpublic participant identities, private roster, proof rows
 * or user email. A player RSVP is explicitly not the same as attendance.
 */
import { acceptedAttendanceUserIds } from "@/lib/sessions/attendance-verification";

import type { PublicMatchdayFacts } from "@/lib/session-review/public-matchday-facts";

type PublicSession = {
  id: string;
  host_id?: string | null;
  venue_id?: string | null;
  start_at?: string | null;
  capacity?: number | null;
  fee_cents?: number | null;
  currency?: string | null;
  description?: string | null;
};

/** Public opt-in is required before a host's name/avatar can be shared. */
export function publicReviewHost(profile: unknown): PublicMatchdayFacts["host"] {
  if (!profile || typeof profile !== "object") return null;
  const p = profile as { is_public?: unknown; display_name?: unknown; username?: unknown; avatar_url?: unknown; display_tier?: unknown };
  if (p.is_public !== true) return null;
  const name = (typeof p.display_name === "string" ? p.display_name : typeof p.username === "string" ? p.username : "").trim().slice(0, 70);
  if (!name) return null;
  const avatar = typeof p.avatar_url === "string" && /^https:\/\//i.test(p.avatar_url) ? p.avatar_url : null;
  // Tier is public presentation metadata, never an entitlement or access check.
  const tier = p.display_tier === "plus" || p.display_tier === "pro" || p.display_tier === "elite" ? p.display_tier : null;
  return { name, avatar_url: avatar, ...(tier ? { tier } : {}) };
}

const validCount = (n: unknown): number | null =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null;

/**
 * Service-client use ONLY after the target session is confirmed PUBLIC.
 * Every read is best-effort. Error/missing data becomes null (unknown), never
 * a fabricated zero. No personally identifying participant data is returned.
 */
export async function getPublicMatchdayFacts(
  db: any, session: PublicSession, privileged: boolean,
): Promise<PublicMatchdayFacts | null> {
  if (!privileged || !session.id) return null;
  const result: PublicMatchdayFacts = {
    host: null, public_reviewers: [], hosted_completed: null, venue_prior_completed: null,
    joined_count: null, verified_count: null,
    capacity: validCount(session.capacity),
    fee_cents: validCount(session.fee_cents),
    currency: typeof session.currency === "string" && /^[A-Z]{3}$/.test(session.currency) ? session.currency : null,
    host_instructions: typeof session.description === "string" ? session.description.trim().slice(0, 400) || null : null,
  };

  const hostTask = async () => {
    if (!session.host_id) return;
    const { data, error } = await db.from("profiles")
      .select("display_name,username,avatar_url,is_public,display_tier")
      .eq("id", session.host_id).maybeSingle();
    if (!error) result.host = publicReviewHost(data);
  };
  const hostCountTask = async () => {
    if (!session.host_id) return;
    const { count, error } = await db.from("sessions").select("id", { count: "exact", head: true })
      .eq("host_id", session.host_id).eq("status", "completed").eq("visibility", "public");
    if (!error) result.hosted_completed = validCount(count);
  };
  const venueTask = async () => {
    if (!session.venue_id || !session.start_at) return;
    const { count, error } = await db.from("sessions").select("id", { count: "exact", head: true })
      .eq("venue_id", session.venue_id).eq("status", "completed")
      .eq("visibility", "public").lt("end_at", session.start_at);
    if (!error) result.venue_prior_completed = validCount(count);
  };
  const joinedTask = async () => {
    const { count, error } = await db.from("session_participants").select("user_id", { count: "exact", head: true })
      .eq("session_id", session.id).in("status", ["joined", "attended"]);
    if (!error) result.joined_count = validCount(count);
  };
  const verifiedTask = async () => {
    const { data, error } = await db.from("attendance_proofs")
      .select("user_id,decision,created_at").eq("session_id", session.id)
      .order("created_at", { ascending: false }).limit(1000);
    // If the page-size limit is hit, the exact count cannot be guaranteed.
    if (!error && Array.isArray(data) && data.length < 1000) {
      result.verified_count = acceptedAttendanceUserIds(data).size;
    }
  };
  const publicReviewersTask = async () => {
    // Visibility requires two independent opt-ins: consent on this verified
    // public review AND an explicitly public player profile.
    const { data: reviews, error } = await db.from("session_reviews")
      .select("reviewer_id")
      .eq("session_id", session.id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .eq("reviewer_kind", "verified")
      .eq("verified_attendance", true)
      .limit(20);
    if (error || !Array.isArray(reviews)) return;
    const ids = [...new Set(reviews.map((r: { reviewer_id?: string | null }) => r.reviewer_id).filter(Boolean))].slice(0, 12);
    if (!ids.length) return;
    const { data: profiles, error: profileError } = await db.from("profiles")
      .select("id,display_name,username,avatar_url,is_public,display_tier")
      .eq("is_public", true)
      .in("id", ids)
      .limit(12);
    if (profileError || !Array.isArray(profiles)) return;
    result.public_reviewers = profiles
      .map(publicReviewHost)
      .filter((p: PublicMatchdayFacts["host"]): p is NonNullable<PublicMatchdayFacts["host"]> => !!p)
      .slice(0, 6);
  };
  await Promise.allSettled([hostTask(), hostCountTask(), venueTask(), joinedTask(), verifiedTask(), publicReviewersTask()]);
  return result;
}
