import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { publicReviewProjection, type PublicPlayer } from "@/lib/session-review/public-projections";
import { createServerOnlyFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { verifyTurnstile } from "@/lib/turnstile.functions";
import { computeVerifiedAggregateRating, type VerifiedAggregateRating } from "@/lib/recap-seo";
import {
  loadSessionArticleRowOutcome,
  summarizeSessionArticleRow,
} from "@/lib/session-article/lookup.server";

// One aggregate-rating rule for the session page, the recap page and the admin list.
export { computeVerifiedAggregateRating };
export type { VerifiedAggregateRating };

/**
 * T142 — the app-side review path.
 *
 * The database owns the rules (`submit_session_review`): authenticated, 1–5
 * stars, ≤5 tags, safe text, session ended within the last 14 days, QR-stamped
 * attendance, and never a host reviewing their own session. This module does
 * not re-implement those as authority — it mirrors them so the UI can decide
 * whether to *show* a form, and it surfaces the RPC's refusal verbatim when the
 * mirror and the truth disagree.
 *
 * `reviewEligibility` is pure and exported because that mirror is the part
 * worth testing: a UI that offers a form the database will always reject is
 * worse than no form, and the only way to keep the two in step is to assert it.
 */

/** Mirrors the RPC's window: `now() <= end_at + interval '14 days'`. */
export const REVIEW_WINDOW_DAYS = 14;

export type ReviewEligibilityInput = {
  /** Viewer is the session host. */
  isHost: boolean;
  /** `sessions.end_at`, ISO string or null. */
  endAt: string | null;
  /** Viewer's `session_participants.status` for this session, if any. */
  participantStatus: string | null;
  /** `session_participants.attended_at`, ISO string or null. */
  attendedAt: string | null;
  /** Viewer already has a review row for this session. */
  alreadyReviewed: boolean;
  sessionStatus?: string | null;
  /** Injected so the window is testable without freezing the clock. */
  now?: number;
};

/**
 * Which review path the viewer may use.
 * - verified: checked in with the QR code (attended + stamp). Uses submit_session_review.
 * - member: an eligible account without QR proof. Uses submit_member_session_review.
 *   Feedback remains moderated and earns distinct review XP, never attendance proof or XP.
 */
export type ReviewKind = "verified" | "member";

export type ReviewEligibility = {
  canReview: boolean;
  alreadyReviewed: boolean;
  /** The review path for an eligible viewer, or null when not eligible. */
  kind: ReviewKind | null;
  /** Why not, in the RPC's own vocabulary, or null when eligible. */
  reason:
    | null
    | "host_cannot_review_own_session"
    | "session_not_ended"
    | "session_cancelled"
    | "review_window_closed"
    | "qr_verified_attendance_required"
    | "already_reviewed";
};

export function reviewEligibility(input: ReviewEligibilityInput): ReviewEligibility {
  const now = input.now ?? Date.now();
  const refuse = (
    reason: NonNullable<ReviewEligibility["reason"]>,
    alreadyReviewed = false,
  ): ReviewEligibility => ({
    canReview: false,
    alreadyReviewed,
    kind: null,
    reason,
  });

  if (input.isHost) {
    return refuse("host_cannot_review_own_session", input.alreadyReviewed);
  }
  if (input.sessionStatus === "cancelled") return refuse("session_cancelled");
  // Order matters: "already reviewed" is the friendliest true answer, so it is
  // reported before the timing rules that would otherwise hide it.
  if (input.alreadyReviewed) {
    return { canReview: false, alreadyReviewed: true, kind: null, reason: "already_reviewed" };
  }
  if (!input.endAt) {
    return refuse("session_not_ended");
  }
  const endMs = Date.parse(input.endAt);
  if (Number.isNaN(endMs) || endMs > now) {
    return refuse("session_not_ended");
  }
  if (now > endMs + REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    return refuse("review_window_closed");
  }
  // QR-verified: the status AND the server stamp. A status without a stamp is a
  // data fault, not attendance, so it falls through to the member rule below.
  if (input.participantStatus === "attended" && input.attendedAt) {
    return { canReview: true, alreadyReviewed: false, kind: "verified", reason: null };
  }
  // Feedback is not attendance. Every otherwise eligible signed-in viewer uses
  // the moderated member path unless the server-stamped QR attendance exists.
  return { canReview: true, alreadyReviewed: false, kind: "member", reason: null };
}

/** The RPC a viewer of this kind must use. The database re-checks the same rule. */
export function reviewRpcFor(
  kind: ReviewKind,
): "submit_session_review" | "submit_member_session_review" {
  return kind === "member" ? "submit_member_session_review" : "submit_session_review";
}

/** Friendly copy for a refusal. The RPC codes are not user-facing. */
export function reviewRefusalMessage(code: string): string {
  switch (code) {
    case "session_cancelled":
      return "Reviews are unavailable for a cancelled session.";
    case "host_cannot_review_own_session":
      return "You hosted this session, so you cannot review it.";
    case "session_not_ended":
      return "Reviews open once the session has ended.";
    case "review_window_closed":
      return `Reviews close ${REVIEW_WINDOW_DAYS} days after the session ends.`;
    case "qr_verified_attendance_required":
      return "Join the session and review it after it ends, or check in with the QR code.";
    case "session_participant_required":
      return "Join the session first, then review it after it ends.";
    case "already_reviewed":
      return "You already reviewed this session.";
    case "review_text_not_allowed":
      return "That review text is not allowed. Please keep it about the session.";
    default:
      return "That review could not be saved. Please try again.";
  }
}

const sessionIdInput = z.object({ session_id: z.string().uuid() }).strict();

type ViewerReviewState = ReviewEligibility & {
  isHost: boolean;
  viewerMembership: "joined" | "attended" | "waitlist" | null;
};

/**
 * The viewer's review state for one session, from server reads. Null when the session does not exist.
 * Shared by the page read and the submit path, so the form and the submit can never disagree.
 */
async function loadViewerReviewState(
  sessionId: string,
  userId: string,
): Promise<ViewerReviewState | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: session, error: sessionError } = await supabaseAdmin
    .from("sessions")
    .select("id, host_id, end_at, status")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionError) throw new Error(sessionError.message);
  if (!session) return null;

  const [{ data: mine, error: mineError }, { data: review, error: reviewError }] =
    await Promise.all([
      supabaseAdmin
        .from("session_participants")
        .select("status, attended_at")
        .eq("session_id", sessionId)
        .eq("user_id", userId)
        .maybeSingle(),
      (supabaseAdmin as any)
        .from("session_reviews")
        .select("id")
        .eq("session_id", sessionId)
        .eq("reviewer_id", userId)
        .maybeSingle(),
    ]);

  if (mineError) throw new Error(mineError.message);
  if (reviewError && (session as any).host_id !== userId) throw new Error(reviewError.message);
  const status = (mine as any)?.status;
  const viewerMembership =
    status === "joined" || status === "attended" || status === "waitlist" ? status : null;
  const eligibility = reviewEligibility({
    isHost: (session as any).host_id === userId,
    endAt: (session as any).end_at ?? null,
    participantStatus: (mine as any)?.status ?? null,
    attendedAt: (mine as any)?.attended_at ?? null,
    alreadyReviewed: Boolean(review),
    sessionStatus: session.status,
  });

  return { ...eligibility, isHost: (session as any).host_id === userId, viewerMembership };
}

async function readAllHostProgressRows<T>(
  queryPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[] | null> {
  const pageSize = 500;
  const maxPages = 20;
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const result = await queryPage(page * pageSize, (page + 1) * pageSize - 1);
    if (result.error || !Array.isArray(result.data)) return null;
    rows.push(...result.data);
    if (result.data.length < pageSize) return rows;
  }
  // Never turn a bounded/incomplete read into a progress count.
  return null;
}

/**
 * Host progress counts. The service client is passed in by the caller: this helper is module level,
 * and a dynamic `*.server` import here would be kept in the client bundle. Every caller is inside a
 * `.handler()` body, where importing `client.server` is legal.
 */
async function loadHostReviewProgress(
  supabaseAdmin: any,
  sessionId: string,
  hostId: string,
): Promise<{ joinedCount: number; reviewedCount: number } | null> {
  const reviewDb = supabaseAdmin as any;
  const [participants, reviews] = await Promise.all([
    readAllHostProgressRows<{
      user_id: string | null;
      status: string;
      moderation_status?: string | null;
    }>((from, to) =>
      reviewDb
        .from("session_participants")
        .select("user_id, status, moderation_status")
        .eq("session_id", sessionId)
        .in("status", ["joined", "attended"])
        .order("user_id", { ascending: true })
        .range(from, to),
    ),
    readAllHostProgressRows<{ reviewer_id: string | null }>((from, to) =>
      reviewDb
        .from("session_reviews")
        .select("reviewer_id")
        .eq("session_id", sessionId)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);
  if (!participants || !reviews) return null;

  const joinedPlayerIds = new Set<string>(
    participants
      .filter(
        (row) =>
          row.user_id &&
          row.user_id !== hostId &&
          (row.status === "joined" || row.status === "attended") &&
          (row.moderation_status ?? "active") === "active",
      )
      .map((row) => row.user_id as string),
  );
  const reviewedPlayerIds = new Set<string>(
    reviews
      .map((row) => row.reviewer_id)
      .filter((id): id is string => !!id && joinedPlayerIds.has(id)),
  );
  return { joinedCount: joinedPlayerIds.size, reviewedCount: reviewedPlayerIds.size };
}

/**
 * Everything the session page needs to decide what to render. Returns null for
 * a signed-out viewer rather than throwing — the page is public.
 */
export const getSessionReviewState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => sessionIdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    if (!userId) return null;

    const state = await loadViewerReviewState(data.session_id, userId);
    if (!state) return null;

    // Whether this viewer's review marked them as played. The claim row is read server side and
    // only its existence is returned.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: claim, error: claimError } = await (supabaseAdmin as any)
      .from("session_attendance_claims")
      .select("id")
      .eq("session_id", data.session_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (claimError) throw new Error(claimError.message);

    const progress = state.isHost
      ? await loadHostReviewProgress(supabaseAdmin, data.session_id, userId)
      : null;
    return {
      ...state,
      claimedAttendance: Boolean(claim),
      ...(state.isHost ? { hostReviewProgress: progress } : {}),
    };
  });

const submitInput = z
  .object({
    session_id: z.string().uuid(),
    stars: z.number().int().min(1).max(5),
    tags: z.array(z.string().max(40)).max(5).default([]),
    review_text: z.string().max(500).default(""),
    consent_public: z.boolean().default(false),
    claim_attendance: z.boolean().optional().default(false),
  })
  .strict();

export const submitSessionReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => submitInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const state = await loadViewerReviewState(data.session_id, userId);
    if (!state) throw new Error("session_not_found");
    // The same rule the page showed. A refusal is raised here, before any RPC is sent, so a waitlisted
    // or not-joined viewer is never sent to the member path. The database re-checks the rule.
    if (!state.canReview || !state.kind) {
      throw new Error(state.reason ?? "qr_verified_attendance_required");
    }

    const { error } = await (supabase as any).rpc(reviewRpcFor(state.kind), {
      _session_id: data.session_id,
      _stars: data.stars,
      _tags: data.tags,
      _review_text: data.review_text,
      _consent_public: data.consent_public,
    });
    // The RPC raises with the codes above; pass them through so the UI can map
    // one to a sentence instead of showing a Postgres string.
    if (error) throw new Error(error.message);

    // A89: eligible joined members qualify automatically on review submission.
    // The database trigger is the sole writer of attendance claims and +40 XP.
    // Never upsert a separate source that violates the review claim constraint.
    let attendanceClaimed = false;
    if (state.kind === "member" && state.viewerMembership === "joined") {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: claim, error: claimError } = await (supabaseAdmin as any)
          .from("session_attendance_claims").select("id")
          .eq("session_id", data.session_id).eq("user_id", userId).maybeSingle();
        if (claimError) console.warn("[session-review] attendance claim read failed", claimError.message);
        else attendanceClaimed = Boolean(claim?.id);
      } catch {
        // A saved review stays saved even if the claim projection is unavailable.
        console.warn("[session-review] attendance claim status unavailable");
      }
    }
    await notifyIndexNowIfRecapQualifies(data.session_id);
    return { ok: true as const, kind: state.kind, attendanceClaimed };
  });

/**
 * T184 — IndexNow after a verified review becomes visible (submit or moderation restore).
 *
 * Recomputes the recap from database truth and pings ONLY when it qualifies for the
 * index. A thin recap never reaches the network. Best-effort: any failure is logged
 * and swallowed, so a ping can never fail the review or moderation action that caused it.
 */
export async function notifyIndexNowIfRecapQualifies(
  sessionId: string,
  fetchImpl?: typeof fetch,
): Promise<{ pinged: boolean }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { buildAutoRecapOnSessionEnd, pingIndexNowForRecap } =
      await import("@/lib/recap-auto.server");
    const admin = supabaseAdmin as any;

    const [sessionRes, reviewRes, photoRes] = await Promise.all([
      admin
        .from("sessions")
        .select("id, slug, title, city, venue_name, start_at, end_at, status, visibility, recap_text")
        .eq("id", sessionId)
        .maybeSingle(),
      admin
        .from("session_reviews")
        .select("stars")
        .eq("session_id", sessionId)
        .eq("status", "visible")
        .eq("consent_public", true)
        .eq("verified_attendance", true)
        .eq("reviewer_kind", "verified"),
      loadPublicSessionPhotos(admin, sessionId),
    ]);
    if (sessionRes.error || reviewRes.error) {
      console.warn("[indexnow] recap read failed; ping skipped", sessionId);
      return { pinged: false };
    }
    const session = sessionRes.data as any;
    if (!session) return { pinged: false };

    const recap = buildAutoRecapOnSessionEnd({
      id: session.id,
      slug: session.slug ?? null,
      title: session.title ?? "Session",
      city: session.city ?? null,
      venue_name: session.venue_name ?? null,
      start_at: session.start_at ?? null,
      end_at: session.end_at ?? null,
      status: session.status ?? null,
      visibility: session.visibility ?? null,
      write_up: session.recap_text ?? null,
      photo_count: photoRes.count ?? 0,
      verified_reviews: ((reviewRes.data ?? []) as Array<{ stars: number }>).map((r) => ({
        stars: Number(r.stars),
        reviewerKind: "verified" as const,
      })),
    });

    const ping = await pingIndexNowForRecap(
      { sessionId: recap.sessionId, url: recap.url, qualifiesForIndex: recap.qualifiesForIndex },
      fetchImpl,
    );
    if (ping.pinged) {
      console.info("[indexnow] recap submitted", recap.url);
    }
    return { pinged: ping.pinged };
  } catch (error) {
    console.warn("[indexnow] ping failed; review action unaffected", error);
    return { pinged: false };
  }
}

// T180: guest email / IP hashing lives in ./session-review-hash.server (server-only; node:crypto).

const guestSubmitInput = z
  .object({
    session_id: z.string().uuid(),
    stars: z.number().int().min(1).max(5),
    tags: z.array(z.string().max(40)).max(5).default([]),
    review_text: z.string().max(500).default(""),
    consent_public: z.boolean().default(false),
    guest_name: z.string().trim().min(1).max(80),
    guest_email: z.string().trim().email().max(254),
    turnstile_token: z.string().min(10).max(2048),
    /**
     * RV4 — the browser's claim token. Optional so an older client still posts a review; without it
     * the review simply cannot be claimed later. Only its SHA-256 hash is stored.
     */
    claim_token: z.string().trim().min(32).max(128).optional(),
  })
  .strict();

export type SubmitGuestSessionReviewInput = z.infer<typeof guestSubmitInput>;

/** The caller's IP for rate limiting: `cf-connecting-ip` first, then the framework's parse. */
function readClientIp(): string | undefined {
  try {
    const cfIp = getRequestHeader("cf-connecting-ip");
    if (cfIp && cfIp.trim()) return cfIp.trim();
  } catch {
    // No request context (or header API unavailable): fall through.
  }
  return getRequestIP({ xForwardedFor: true }) ?? undefined;
}

/**
 * T180 — Guest session review submission.
 * Verifies Turnstile server-side, hashes the guest email with SHA-256 before
 * calling the database RPC, and queues the review as `pending`.
 */
// Guest reviews are public only for ended PUBLIC sessions and are protected by
// server-verified Turnstile, per-email/per-IP rate limits, pending moderation,
// and hash-only contact storage. No account creation is required to submit.
export const submitGuestSessionReview = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => guestSubmitInput.parse(d))
  .handler(async ({ data }) => {
    const turnstile = await verifyTurnstile({
      data: { token: data.turnstile_token },
    });
    if (!turnstile.ok) {
      throw new Error(turnstile.reason ?? "captcha_invalid");
    }
    // The eight-argument SQL RPC applies content and rate limits but does not
    // enforce visibility; gate private/cancelled sessions before service-role
    // execution. A guessed UUID must not expose or accept private reviews.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: guestSession, error: guestSessionError } = await supabaseAdmin
      .from("sessions").select("id,visibility,status,end_at")
      .eq("id", data.session_id).maybeSingle();
    if (guestSessionError || !guestSession || guestSession.visibility !== "public") {
      throw new Error("session_not_found");
    }
    if (guestSession.status === "cancelled") throw new Error("session_cancelled");
    const endMs = Date.parse(guestSession.end_at ?? "");
    if (!Number.isFinite(endMs) || Date.now() < endMs ||
        Date.now() > endMs + 14 * 86_400_000) {
      throw new Error("review_window_closed");
    }

    const { hashGuestEmail, hashIp } = await import("./session-review-hash.server");
    const guestEmailHash = hashGuestEmail(data.guest_email);

    // Prefer Cloudflare's client address; fall back to the framework's X-Forwarded-For parse.
    let ipHash: string | null = null;
    try {
      const rawIp = readClientIp();
      if (rawIp && rawIp.trim()) {
        ipHash = hashIp(rawIp);
      }
    } catch {
      ipHash = null;
    }

    // RV4 — the claim token is hashed here and stored with the review, so the review id alone is not
    // a credential. The nine-argument overload records it in the same transaction as the insert.
    const claimTokenHash = data.claim_token
      ? (await import("./session-guest-claim.server")).hashClaimToken(data.claim_token)
      : null;
    const { data: reviewId, error } = await (supabaseAdmin as any).rpc(
      "submit_guest_session_review",
      {
        _session_id: data.session_id,
        _stars: data.stars,
        _tags: data.tags,
        _review_text: data.review_text,
        _consent_public: data.consent_public,
        _guest_name: data.guest_name.trim(),
        _guest_email_hash: guestEmailHash,
        _ip_hash: ipHash,
        ...(claimTokenHash ? { _claim_token_hash: claimTokenHash } : {}),
      },
    );
    if (error) throw new Error(error.message);
    return {
      ok: true as const,
      review_id: (reviewId as string) ?? null,
      status: "pending" as const,
    };
  });

/**
 * One public review row. Fixed at the columns below — never reviewer identity,
 * email or IP hash.
 */
const PUBLIC_REVIEW_COLUMNS =
  "id, reviewer_id, stars, tags, review_text, created_at, host_reply, host_replied_at, reviewer_kind, verified_attendance, guest_name";

type PublicReviewRow = {
  reviewer_id?: string | null;
  profile?: PublicPlayer | null;
  id: string;
  stars: number;
  tags: string[];
  review_text: string;
  created_at: string;
  host_reply: string | null;
  host_replied_at: string | null;
  reviewer_kind?: string;
  verified_attendance?: boolean;
  guest_name?: string | null;
};

const listInput = z
  .object({
    session_id: z.string().uuid(),
    /** Rows to skip. Paging is stable because the read orders by (created_at, id). */
    offset: z.number().int().min(0).max(10_000).optional(),
    /** Page size. 10 by default; 50 is the hard ceiling so one call cannot dump the table. */
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict();

/**
 * Reviews the public may see: visible and consented, on a PUBLIC session only.
 * Readable signed-out, because recaps are public. anon has no grant on
 * session_reviews (migration 20261022097000), so this reads with the service role
 * and is itself the gate: public session, visible + consented rows, and a fixed
 * column list that never includes reviewer identity, email or IP hashes.
 * Guest/member/unverified rows are returned as-is but never enter the aggregate.
 *
 * SB-31: pages at 10 rows by default. `hasMore` comes from reading one row past
 * the page, so it is a fact rather than a guess, and `nextOffset` is what the
 * caller sends next. `aggregateRating` is computed over every visible + consented
 * row of the session, not over the page — a rating must not shrink as you scroll.
 */
export const listPublicSessionReviews = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => listInput.parse(d))
  .handler(async ({ data }) => {
    const offset = data.offset ?? 0;
    const limit = data.limit ?? 10;
    const emptyPage = {
      reviews: [] as PublicReviewRow[],
      aggregateRating: computeVerifiedAggregateRating([]),
      hasMore: false,
      nextOffset: null as number | null,
    };
    if (!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) {
      return emptyPage;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Same fail-closed rule as getRecapPublicData: a private (or unknown) session's
    // reviews are never listed, even to someone who has its id.
    const { data: session, error: sessionError } = await (supabaseAdmin as any)
      .from("sessions")
      .select("visibility")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessionError) throw new Error(sessionError.message);
    if (String(session?.visibility ?? "").toLowerCase() !== "public") {
      return emptyPage;
    }
    // Read one row past the page: its presence is the whole proof of `hasMore`.
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("session_reviews")
      .select(PUBLIC_REVIEW_COLUMNS)
      .eq("session_id", data.session_id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit);
    if (error) throw new Error(error.message);
    const fetched = (rows ?? []) as PublicReviewRow[];
    const page = fetched.slice(0, limit);
    const reviewerIds = page.map(r => r.reviewer_id).filter((id): id is string => !!id);
    const profiles = reviewerIds.length ? await supabaseAdmin.from("profiles")
      .select("id,is_public,display_name,avatar_url,display_tier").in("id", reviewerIds).eq("is_public", true) : { data: [], error: null };
    if (profiles.error) throw new Error("public_review_profiles_unavailable");
    const reviews = page.map(r => publicReviewProjection(r, profiles.data ?? []));
    const hasMore = fetched.length > limit;

    const { data: ratingRows, error: ratingError } = await (supabaseAdmin as any)
      .from("session_reviews")
      .select("stars, reviewer_kind, verified_attendance")
      .eq("session_id", data.session_id)
      .eq("status", "visible")
      .eq("consent_public", true);
    if (ratingError) throw new Error(ratingError.message);

    return {
      reviews,
      aggregateRating: computeVerifiedAggregateRating(
        (ratingRows ?? []) as Array<{
          stars: number;
          reviewer_kind?: string | null;
          verified_attendance?: boolean | null;
        }>,
      ),
      hasMore,
      nextOffset: hasMore ? offset + reviews.length : null,
    };
  });

export type PublicSessionPhoto = { id: string; url: string; caption: string | null; is_video: boolean };
export const loadPublicSessionPhotos = createServerOnlyFn(async (db: any, sessionId: string): Promise<{ count: number; photos: PublicSessionPhoto[] }> => {
  const { readSignedPublicGallery } = await import("@/lib/session-review/public-gallery.server");
  return readSignedPublicGallery(db, sessionId);
});

/** The personal tile is optional. Direct authenticated SELECT on session_reviews is
 * intentionally revoked even when the viewer owns the row. After auth middleware,
 * use a narrow service-role read scoped to the current user; never expose the key
 * or let an unavailable private lookup crash public recap/article pages. */
export const getOwnSessionReview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    if (!context.userId || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return { kind: "unavailable" } as const;
    }
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { readOwnReviewScoped } = await import("@/lib/session-review/own-review.server");
      return await readOwnReviewScoped(supabaseAdmin, data.session_id, context.userId);
    } catch {
      return { kind: "unavailable" } as const;
    }
  });

/** Safe public match-gallery listing; gallery images are not attributed to reviews. */
export const listPublicSessionPhotos = createServerFn({method:"POST"})
  .inputValidator((d:unknown)=>z.object({session_id:z.string().uuid()}).strict().parse(d))
  .handler(async({data})=>{
    if(!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)) return {photos:[] as PublicSessionPhoto[],count:0};
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {data:session,error}=await supabaseAdmin.from("sessions").select("visibility").eq("id",data.session_id).maybeSingle();
    if(error) throw new Error("public_gallery_unavailable");
    if(session?.visibility!=="public") return {photos:[] as PublicSessionPhoto[],count:0};
    return loadPublicSessionPhotos(supabaseAdmin,data.session_id);
  });

const recapInput = z.object({ session_id: z.union([z.string().uuid(), z.string().regex(/^[a-z0-9][a-z0-9-]{1,179}$/)]) }).strict();

/**
 * T144 — the public recap payload.
 *
 * Public on purpose: a recap that only a signed-in player can read cannot be
 * indexed, and indexability is the whole point of the threshold. What is
 * public here is only what the reviewer consented to publish plus the
 * session's own facts. MVP awards and XP are NOT in this payload — they stay
 * behind sign-in on the page.
 */
export const getRecapPublicData = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => recapInput.parse(d))
  .handler(async ({ data }) => {
    const hasServiceKey = Boolean(
      process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
    );
    let db: any = null;
    if (hasServiceKey) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      db = supabaseAdmin;
    } else {
      const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const key =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) return null;
      const { createClient } = await import("@supabase/supabase-js");
      db = createClient(url, key, {
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      });
    }

    const { data: session, error: sessionError } = await db
      .from("sessions")
      .select("id, title, start_at, end_at, venue_name, city, recap_text, visibility, status, slug, host_id, venue_id, capacity, fee_cents, currency, description, mvp_voting_closes_at, mvp_resolved_at")
      .eq(/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(data.session_id) ? "id" : "slug", data.session_id)
      .maybeSingle();
    if (sessionError) throw new Error(sessionError.message);
    if (!session) return null;
    // Phase C review (Major): a private session is never public data. Fail closed on a
    // missing visibility. Cancelled / QA / not-ended recaps stay readable but are never
    // index-eligible (the shared predicate below decides).
    if (String((session as any).visibility ?? "").toLowerCase() !== "public") return null;
    const resolvedSessionId = String((session as any).id);
    // Display every approved, public-consented review (guest/member/verified).
    // Only QR-verified reviews count toward SEO aggregate stars and indexing.
    const { data: reviews, error: reviewError } = hasServiceKey
      ? await db
          .from("session_reviews")
          .select("id, reviewer_id, stars, review_text, created_at, reviewer_kind, verified_attendance, guest_name")
          .eq("session_id", resolvedSessionId)
          .eq("status", "visible")
          .eq("consent_public", true)
          .order("created_at", { ascending: false })
          .limit(100)
      : { data: [], error: null };
    if (reviewError) throw new Error(reviewError.message);
    const reviewerIds = (reviews ?? []).map((r: { reviewer_id: string | null }) => r.reviewer_id).filter(Boolean);
    const profiles = reviewerIds.length ? await db.from("profiles")
      .select("id,is_public,display_name,avatar_url,display_tier").in("id", reviewerIds).eq("is_public", true) : { data: [], error: null };
    if (profiles.error) throw new Error("public_review_profiles_unavailable");
    const safeReviews = (reviews ?? []).map((r: any) => publicReviewProjection(r, profiles.data ?? []));

    // Show only already-public gallery media. These are session photographs,
    // not attachments to a particular review.
    const { count: photoCount, photos: publicPhotos } = hasServiceKey
      ? await loadPublicSessionPhotos(db, resolvedSessionId)
      : { count: 0, photos: [] as PublicSessionPhoto[] };

    const writeUp = String((session as any).recap_text ?? "");
    const verifiedReviews = (
      (reviews ?? []) as Array<{
        id: string;
        stars: number;
        review_text: string;
        created_at: string;
        reviewer_kind?: string;
        verified_attendance?: boolean;
        guest_name?: string | null;
      }>
    ).filter((r) => r.verified_attendance === true && r.reviewer_kind === "verified");

    // Eligibility is the shared recap rule (public, ended, not cancelled, not [QA]) —
    // the same predicate the sitemap and the IndexNow ping use, not a copy of it.
    const { buildAutoRecapOnSessionEnd } = await import("@/lib/recap-auto.server");
    const recap = buildAutoRecapOnSessionEnd({
      id: (session as any).id,
      slug: (session as any).slug ?? null,
      title: (session as any).title ?? "Session",
      start_at: (session as any).start_at ?? null,
      end_at: (session as any).end_at ?? null,
      venue_name: (session as any).venue_name ?? null,
      city: (session as any).city ?? null,
      status: (session as any).status ?? null,
      visibility: (session as any).visibility ?? null,
      write_up: writeUp,
      photo_count: photoCount ?? 0,
      verified_reviews: verifiedReviews.map((r) => ({
        stars: r.stars,
        reviewerKind: "verified" as const,
      })),
    });
    const indexEligible = recap.eligible;
    // 027 T041: the automatic story, read with the failure-aware lookup. A private draft or a
    // missing article yields no URL; a failed read is reported as failed, never as "none".
    const storyLookup = await loadSessionArticleRowOutcome(db, resolvedSessionId);
    const story =
      storyLookup.state === "found"
        ? { lookup: "found" as const, ...summarizeSessionArticleRow(storyLookup.row) }
        : { lookup: storyLookup.state, ...summarizeSessionArticleRow(null) };

    // Optional public aggregate. Never a reason to fail the main review
    // journal; preserve the authored article and filter all private profiles.
    const { getPublicMatchdayFacts } = await import("@/lib/session-review/public-matchday-facts.server");
    const { withDeadline } = await import("@/lib/ssr-deadline");
    const publicFacts = await withDeadline(
      getPublicMatchdayFacts(db, session as any, hasServiceKey).catch(() => null),
      1_200,
      null,
      "optional public matchday facts",
    );

    return {
      publicFacts,
      session: {
        id: (session as any).id,
        title: (session as any).title ?? "Session",
        start_at: (session as any).start_at ?? null,
        end_at: (session as any).end_at ?? null,
        venue_name: (session as any).venue_name ?? null,
        city: (session as any).city ?? null,
        slug: (session as any).slug ?? null,
        status: (session as any).status ?? null,
        mvp_voting_closes_at: (session as any).mvp_voting_closes_at ?? null,
        mvp_resolved_at: (session as any).mvp_resolved_at ?? null,
      },
      reviews: (safeReviews as Array<{ profile?: PublicPlayer | null; id: string; stars: number; review_text: string; created_at: string; reviewer_kind?: string; verified_attendance?: boolean; guest_name?: string | null }>),
      aggregateRating: computeVerifiedAggregateRating(verifiedReviews),
      writeUp,
      writeUpWords: recap.summary.writeUpWords,
      photoCount: photoCount ?? 0,
      publicPhotos,
      indexEligible,
      story,
    };
  });

const moderateActionEnum = z.enum([
  "hide",
  "restore",
  "soft_delete",
  "purge",
  "visible",
  "hidden",
  "flagged",
]);

const moderateReviewInput = z
  .object({
    review_id: z.string().uuid(),
    action: moderateActionEnum,
    reason: z.string().trim().min(8).max(500),
  })
  .strict();

/**
 * T185 — Inline and admin-surface moderation for session reviews.
 * Delegates role enforcement, audit logging, and aggregate recomputation to
 * `public.moderate_session_review`.
 */
export const moderateSessionReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => moderateReviewInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { data: result, error } = await (supabase as any).rpc("moderate_session_review", {
      _review_id: data.review_id,
      _status: data.action,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    // A restore can make a verified review visible again, which can make the recap qualify.
    if (data.action === "restore" || data.action === "visible") {
      const { data: row } = await (supabase as any)
        .from("session_reviews")
        .select("session_id")
        .eq("id", data.review_id)
        .maybeSingle();
      if (row?.session_id) await notifyIndexNowIfRecapQualifies(String(row.session_id));
    }
    return {
      ok: true as const,
      aggregate: (result as { review_count?: number; rating_value?: number } | null) ?? null,
    };
  });

const moderateCommentInput = z
  .object({
    comment_id: z.string().uuid(),
    action: moderateActionEnum,
    reason: z.string().trim().min(8).max(500),
  })
  .strict();

/**
 * T185 — Inline and admin-surface moderation for article comments.
 */
export const moderateArticleComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => moderateCommentInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { data: result, error } = await (supabase as any).rpc("moderate_article_comment", {
      _comment_id: data.comment_id,
      _status: data.action,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return {
      ok: true as const,
      result: (result as { status?: string; comment_id?: string } | null) ?? null,
    };
  });

const adminReviewsFilterInput = z
  .object({
    filter: z.enum(["pending", "hidden", "deleted"]).default("pending"),
  })
  .strict();

export type AdminReviewQueueItem = {
  id: string;
  targetType: "session_review" | "article_comment";
  parentId: string;
  authorLabel: string;
  reviewerKind: "verified" | "member" | "guest" | "commenter";
  verifiedAttendance: boolean;
  stars: number | null;
  body: string;
  status: string;
  deletedAt: string | null;
  recoverableUntil: string | null;
  isRecoverable: boolean;
  createdAt: string;
  moderationReason: string | null;
  moderatedAt: string | null;
};

/**
 * T185 — Admin / moderator queue for `/admin/reviews` (`hidden` / `deleted` / `pending`).
 * Never selects `guest_email_hash` or `ip_hash`.
 */
export const listModeratedReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => adminReviewsFilterInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const [adminRes, superRes, modRes] = await Promise.all([
      (supabase as any).rpc("has_role", { _user_id: userId, _role: "admin" }),
      (supabase as any).rpc("has_role", { _user_id: userId, _role: "super_admin" }),
      (supabase as any).rpc("has_role", { _user_id: userId, _role: "moderator" }),
    ]);
    const isAdmin = Boolean(adminRes?.data || superRes?.data);
    const isModerator = Boolean(modRes?.data);
    if (!isAdmin && !isModerator) {
      throw new Error("staff_only");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const statusFilter = data.filter;

    const [reviewsRes, commentsRes] = await Promise.all([
      (supabaseAdmin as any)
        .from("session_reviews")
        .select(
          "id, session_id, reviewer_id, reviewer_kind, verified_attendance, guest_name, stars, review_text, status, deleted_at, created_at, moderation_reason, moderated_at",
        )
        .eq("status", statusFilter)
        .order("created_at", { ascending: false })
        .limit(100),
      statusFilter === "pending"
        ? Promise.resolve({ data: [], error: null })
        : (supabaseAdmin as any)
            .from("article_comments")
            .select(
              "id, article_id, user_id, body, status, deleted_at, created_at, moderation_reason, moderated_at",
            )
            .eq("status", statusFilter)
            .order("created_at", { ascending: false })
            .limit(100),
    ]);

    if (reviewsRes.error) throw new Error(reviewsRes.error.message);
    if (commentsRes.error) throw new Error(commentsRes.error.message);

    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    const reviewItems: AdminReviewQueueItem[] = ((reviewsRes.data ?? []) as any[]).map((r) => {
      const deletedMs = r.deleted_at ? Date.parse(r.deleted_at) : NaN;
      const recoverableUntil = !Number.isNaN(deletedMs)
        ? new Date(deletedMs + thirtyDaysMs).toISOString()
        : null;
      const isRecoverable =
        r.status !== "deleted" || (!Number.isNaN(deletedMs) && nowMs - deletedMs <= thirtyDaysMs);
      return {
        id: String(r.id),
        targetType: "session_review",
        parentId: String(r.session_id),
        authorLabel:
          r.reviewer_kind === "guest"
            ? `Guest: ${r.guest_name ?? "Guest"}`
            : `Player ${String(r.reviewer_id ?? "").slice(0, 8)}`,
        reviewerKind:
          r.reviewer_kind === "guest" || r.reviewer_kind === "member"
            ? r.reviewer_kind
            : "verified",
        verifiedAttendance: Boolean(r.verified_attendance),
        stars: typeof r.stars === "number" ? r.stars : null,
        body: String(r.review_text ?? ""),
        status: String(r.status),
        deletedAt: r.deleted_at ?? null,
        recoverableUntil,
        isRecoverable,
        createdAt: String(r.created_at),
        moderationReason: r.moderation_reason ?? null,
        moderatedAt: r.moderated_at ?? null,
      };
    });

    const commentItems: AdminReviewQueueItem[] = ((commentsRes.data ?? []) as any[]).map((c) => {
      const deletedMs = c.deleted_at ? Date.parse(c.deleted_at) : NaN;
      const recoverableUntil = !Number.isNaN(deletedMs)
        ? new Date(deletedMs + thirtyDaysMs).toISOString()
        : null;
      const isRecoverable =
        c.status !== "deleted" || (!Number.isNaN(deletedMs) && nowMs - deletedMs <= thirtyDaysMs);
      return {
        id: String(c.id),
        targetType: "article_comment",
        parentId: String(c.article_id),
        authorLabel: `Member ${String(c.user_id ?? "").slice(0, 8)}`,
        reviewerKind: "commenter",
        verifiedAttendance: false,
        stars: null,
        body: String(c.body ?? ""),
        status: String(c.status),
        deletedAt: c.deleted_at ?? null,
        recoverableUntil,
        isRecoverable,
        createdAt: String(c.created_at),
        moderationReason: c.moderation_reason ?? null,
        moderatedAt: c.moderated_at ?? null,
      };
    });

    return {
      isAdmin,
      isModerator,
      items: [...reviewItems, ...commentItems],
    };
  });

/** Lowercase + dashes only, because the article slug rule is that narrow. */
export function recapArticleSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 160) || "session-recap"
  );
}

const recapArticleInput = z.object({ session_id: z.string().uuid() }).strict();

/**
 * T144 — "Turn into article".
 *
 * Creates a DRAFT through the same article engine the rest of the product
 * uses, so the SEO readiness gate, the slug rules and the article schema all
 * apply. It never publishes: publishing is the owner's decision and T145
 * gates it behind the readiness score.
 *
 * Admin-only, matching `upsertArticle`'s own authority.
 */
export const createRecapArticle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => recapArticleInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Admin access required");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: session } = await (supabaseAdmin as any)
      .from("sessions")
      .select("id, title, city, recap_text, start_at")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) throw new Error("Session not found");

    const { data: reviews } = await (supabaseAdmin as any)
      .from("session_reviews")
      .select("stars, review_text")
      .eq("session_id", data.session_id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .order("created_at", { ascending: false })
      .limit(20);

    const title = `${(session as any).title ?? "Session"} — recap`;
    const writeUp = String((session as any).recap_text ?? "").trim();
    const quotes = (reviews ?? [])
      .map((r: any) => String(r.review_text ?? "").trim())
      .filter(Boolean);

    const body_md = [
      writeUp,
      quotes.length
        ? ["## What players said", ...quotes.map((q: string) => `> ${q}`)].join("\n\n")
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const { upsertArticle } = await import("@/lib/admin-articles.functions");
    const article = await upsertArticle({
      data: {
        slug: recapArticleSlug(title),
        title,
        excerpt: writeUp ? writeUp.slice(0, 240) : `A recap of ${title}.`,
        body_md,
        city: (session as any).city ?? null,
        status: "draft",
        featured: false,
        faq: [],
      },
    });

    const slug = (article as any)?.slug ?? recapArticleSlug(title);
    return { ok: true as const, slug };
  });
