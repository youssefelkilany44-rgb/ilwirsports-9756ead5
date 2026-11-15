/**
 * T184 (FR-087) — Automated Session Recap Engine, IndexNow ping, and internal links.
 *
 * Design invariants:
 * 1. Canonical recap URLs prefer the unique, stored session slug for a readable
 *    title link; sessions without a slug retain the immutable UUID fallback.
 *    The sessions_slug_unique database index prevents duplicate public slugs.
 * 2. Refuses non-ended, cancelled, non-public (private/unlisted), or `[QA]`
 *    sessions so test or private sessions never leak into recaps, sitemaps, or
 *    internal link rails.
 * 3. Evaluates `recapIndexDecision` from `@/lib/recap-seo`. Thin recaps remain
 *    `qualifiesForIndex: false` (`noindex,nofollow`), are excluded from
 *    `sitemap-recaps.xml`, and NEVER ping IndexNow.
 */

import { APP_ORIGIN } from "@/lib/routes";
import { isQaSessionRow, isQaSessionTitle } from "@/lib/session-qa";
import {
  countRecapWords,
  recapAggregateRating,
  recapIndexDecision,
  recapRobots,
  type RatingReview,
  type RecapIndexDecision,
} from "@/lib/recap-seo";

export { countRecapWords };

export const INDEXNOW_KEY = "ilwirsports-indexnow-2026-key";
export const INDEXNOW_KEY_LOCATION = `${APP_ORIGIN}/ilwir-indexnow-key.txt`;
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_TIMEOUT_MS = 5000;

export type AutoRecapSessionInput = {
  id: string;
  title: string;
  slug?: string | null;
  sport_name?: string | null;
  city?: string | null;
  host_id?: string | null;
  venue_name?: string | null;
  start_at?: string | null;
  end_at?: string | null;
  status?: string | null;
  visibility?: string | null;
  is_qa?: boolean;
  attended_count?: number;
  verified_reviews?: Array<{
    stars: number;
    review_text?: string | null;
    reviewerKind?: "verified" | "member" | "guest" | null;
  }>;
  write_up?: string | null;
  photo_count?: number;
  /** Optional clock override (epoch ms) for deterministic testing. */
  now?: number;
};

export type AutoRecapRefusalReason =
  | "invalid_session_id"
  | "qa_session"
  | "session_cancelled"
  | "session_private"
  | "session_not_ended";

export type AutoRecapResult = {
  sessionId: string;
  path: string;
  url: string;
  canonicalUrl: string;
  eligible: boolean;
  refusalReason: AutoRecapRefusalReason | null;
  qualifiesForIndex: boolean;
  robots: string;
  decision: RecapIndexDecision & { index: boolean };
  rating: ReturnType<typeof recapAggregateRating>;
  summary: {
    title: string;
    sportName: string | null;
    city: string | null;
    venueName: string | null;
    attendedCount: number;
    verifiedReviewCount: number;
    writeUpWords: number;
    photoCount: number;
  };
};

// SB-24: one QA rule, shared with automation, home and admin cleanup (src/lib/session-qa.ts).
export { isQaSessionTitle };

export function buildAutoRecapOnSessionEnd(session: AutoRecapSessionInput): AutoRecapResult {
  const cleanId = String(session.id ?? "").trim();
  const candidateSlug = String(session.slug ?? "").trim();
  const canonicalKey = /^[a-z0-9][a-z0-9-]{1,179}$/.test(candidateSlug) ? candidateSlug : cleanId;
  const path = `/sessions/${encodeURIComponent(canonicalKey)}/recap`;
  const url = `${APP_ORIGIN}${path}`;

  const rawReviews = session.verified_reviews ?? [];
  const verifiedOnly: RatingReview[] = rawReviews
    .filter((r) => r.reviewerKind === "verified") // fail closed: unknown kind is not verified
    .map((r) => ({ stars: r.stars, reviewerKind: "verified" as const }));

  const writeUpWords = countRecapWords(session.write_up);
  const photoCount = Math.max(0, Number(session.photo_count ?? 0));
  const attendedCount = Math.max(0, Number(session.attended_count ?? 0));

  const rawDecision = recapIndexDecision({
    verifiedReviews: verifiedOnly.length,
    writeUpWords,
    photos: photoCount,
  });

  const rating = recapAggregateRating(verifiedOnly);

  const nowMs = session.now ?? Date.now();
  const endMs = session.end_at ? Date.parse(session.end_at) : Number.NaN;

  let refusalReason: AutoRecapRefusalReason | null = null;
  if (!cleanId) {
    refusalReason = "invalid_session_id";
  } else if (isQaSessionRow(session)) {
    refusalReason = "qa_session";
  } else if (session.status && ["cancelled", "canceled"].includes(session.status.toLowerCase())) {
    refusalReason = "session_cancelled";
  } else if ((session.visibility ?? "").toLowerCase() !== "public") {
    // fail closed
    refusalReason = "session_private";
  } else if (Number.isNaN(endMs) || endMs > nowMs) {
    refusalReason = "session_not_ended";
  }

  const eligible = refusalReason === null;
  const qualifiesForIndex = eligible && rawDecision.indexable;
  const effectiveDecision: RecapIndexDecision & { index: boolean } = eligible
    ? { ...rawDecision, index: rawDecision.indexable }
    : { indexable: false, index: false, reason: "too_thin" };

  return {
    sessionId: cleanId,
    path,
    url,
    canonicalUrl: url,
    eligible,
    refusalReason,
    qualifiesForIndex,
    robots: recapRobots(effectiveDecision),
    decision: effectiveDecision,
    rating: eligible ? rating : null,
    summary: {
      title: String(session.title ?? "Session").trim() || "Session",
      sportName: session.sport_name ?? null,
      city: session.city ?? null,
      venueName: session.venue_name ?? null,
      attendedCount,
      verifiedReviewCount: verifiedOnly.length,
      writeUpWords,
      photoCount,
    },
  };
}

export type IndexNowPingResult =
  | {
      pinged: false;
      reason: "below_threshold" | "invalid_url" | "network_error";
      status?: number;
    }
  | {
      pinged: true;
      reason: "submitted";
      status: number;
      keyLocation: string;
      url: string;
    };

/**
 * Notifies IndexNow when — and only when — a recap has crossed the quality
 * threshold (`qualifiesForIndex === true`). Thin recaps never ping IndexNow.
 */
export async function pingIndexNowForRecap(
  recap: { sessionId: string; url: string; qualifiesForIndex: boolean },
  fetchImpl: typeof fetch = fetch,
): Promise<IndexNowPingResult> {
  if (!recap.qualifiesForIndex) {
    return { pinged: false, reason: "below_threshold" };
  }
  if (!recap.url || !recap.url.startsWith(APP_ORIGIN)) {
    return { pinged: false, reason: "invalid_url" };
  }

  try {
    const response = await fetchImpl(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        host: new URL(APP_ORIGIN).host,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList: [recap.url],
      }),
      // A slow IndexNow must never hold up the review submit that triggered the ping.
      signal: AbortSignal.timeout(INDEXNOW_TIMEOUT_MS),
    });

    if (!response.ok) {
      return { pinged: false, reason: "network_error", status: response.status };
    }

    return {
      pinged: true,
      reason: "submitted",
      status: response.status,
      keyLocation: INDEXNOW_KEY_LOCATION,
      url: recap.url,
    };
  } catch {
    return { pinged: false, reason: "network_error" };
  }
}

export type RecapInternalLinkCandidate = {
  sessionId: string;
  title: string;
  city?: string | null;
  hostId?: string | null;
  sportSlug?: string | null;
  qualifiesForIndex: boolean;
};

export type RecapInternalLink = {
  sessionId: string;
  title: string;
  href: string;
  url: string;
  city: string | null;
  hostId: string | null;
  surfaces: Array<"host_profile" | "city_hub" | "journal">;
};

/**
 * Produces internal link descriptors for host profile, city hub, and `/journal`.
 * Only recaps that qualify for indexing are linked on public discovery hubs.
 */
export function buildRecapInternalLinks(
  recaps: RecapInternalLinkCandidate[],
  filter?: {
    city?: string;
    hostId?: string;
    surface?: "host_profile" | "city_hub" | "journal";
  },
): RecapInternalLink[] {
  const normalizedCity = filter?.city?.trim().toLowerCase();
  const normalizedHostId = filter?.hostId?.trim();

  return recaps
    .filter((r) => {
      if (!r.qualifiesForIndex) return false;
      if (!r.sessionId || !r.sessionId.trim()) return false;
      if (isQaSessionTitle(r.title)) return false;
      if (normalizedCity && (r.city ?? "").trim().toLowerCase() !== normalizedCity) {
        return false;
      }
      if (normalizedHostId && (r.hostId ?? "").trim() !== normalizedHostId) {
        return false;
      }
      return true;
    })
    .map((r) => {
      const cleanId = r.sessionId.trim();
      const href = `/sessions/${encodeURIComponent(cleanId)}/recap`;
      const surfaces: Array<"host_profile" | "city_hub" | "journal"> = ["journal"];
      if (r.hostId) surfaces.unshift("host_profile");
      if (r.city) surfaces.push("city_hub");
      return {
        sessionId: cleanId,
        title: r.title.trim() || "Session Recap",
        href,
        url: `${APP_ORIGIN}${href}`,
        city: r.city ?? null,
        hostId: r.hostId ?? null,
        surfaces,
      };
    });
}
