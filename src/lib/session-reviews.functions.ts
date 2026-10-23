import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
  /** Injected so the window is testable without freezing the clock. */
  now?: number;
};

export type ReviewEligibility = {
  canReview: boolean;
  alreadyReviewed: boolean;
  /** Why not, in the RPC's own vocabulary, or null when eligible. */
  reason:
    | null
    | "host_cannot_review_own_session"
    | "session_not_ended"
    | "review_window_closed"
    | "qr_verified_attendance_required"
    | "already_reviewed";
};

export function reviewEligibility(input: ReviewEligibilityInput): ReviewEligibility {
  const now = input.now ?? Date.now();

  if (input.isHost) {
    return { canReview: false, alreadyReviewed: input.alreadyReviewed, reason: "host_cannot_review_own_session" };
  }
  // Order matters: "already reviewed" is the friendliest true answer, so it is
  // reported before the timing rules that would otherwise hide it.
  if (input.alreadyReviewed) {
    return { canReview: false, alreadyReviewed: true, reason: "already_reviewed" };
  }
  if (!input.endAt) {
    return { canReview: false, alreadyReviewed: false, reason: "session_not_ended" };
  }
  const endMs = Date.parse(input.endAt);
  if (Number.isNaN(endMs) || endMs > now) {
    return { canReview: false, alreadyReviewed: false, reason: "session_not_ended" };
  }
  if (now > endMs + REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
    return { canReview: false, alreadyReviewed: false, reason: "review_window_closed" };
  }
  // The RPC requires BOTH the status and the stamp; a status without a stamp is
  // a data fault, not attendance.
  if (input.participantStatus !== "attended" || !input.attendedAt) {
    return { canReview: false, alreadyReviewed: false, reason: "qr_verified_attendance_required" };
  }
  return { canReview: true, alreadyReviewed: false, reason: null };
}

/** Friendly copy for a refusal. The RPC codes are not user-facing. */
export function reviewRefusalMessage(code: string): string {
  switch (code) {
    case "host_cannot_review_own_session":
      return "You hosted this session, so you cannot review it.";
    case "session_not_ended":
      return "Reviews open once the session has ended.";
    case "review_window_closed":
      return `Reviews close ${REVIEW_WINDOW_DAYS} days after the session ends.`;
    case "qr_verified_attendance_required":
      return "Only players who checked in with the QR code can review this session.";
    case "already_reviewed":
      return "You already reviewed this session.";
    case "review_text_not_allowed":
      return "That review text is not allowed. Please keep it about the session.";
    default:
      return "That review could not be saved. Please try again.";
  }
}

const sessionIdInput = z.object({ session_id: z.string().uuid() }).strict();

/**
 * Everything the session page needs to decide what to render. Returns null for
 * a signed-out viewer rather than throwing — the page is public.
 */
export const getSessionReviewState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => sessionIdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("sessions")
      .select("id, host_id, end_at")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessionError) throw new Error(sessionError.message);
    if (!session) return null;

    const [{ data: mine }, { data: review }] = await Promise.all([
      supabaseAdmin
        .from("session_participants")
        .select("status, attended_at")
        .eq("session_id", data.session_id)
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("session_reviews")
        .select("id")
        .eq("session_id", data.session_id)
        .eq("reviewer_id", userId)
        .maybeSingle(),
    ]);

    const eligibility = reviewEligibility({
      isHost: (session as any).host_id === userId,
      endAt: (session as any).end_at ?? null,
      participantStatus: (mine as any)?.status ?? null,
      attendedAt: (mine as any)?.attended_at ?? null,
      alreadyReviewed: Boolean(review),
    });

    return { ...eligibility, isHost: (session as any).host_id === userId };
  });

const submitInput = z
  .object({
    session_id: z.string().uuid(),
    stars: z.number().int().min(1).max(5),
    tags: z.array(z.string().max(40)).max(5).default([]),
    review_text: z.string().max(500).default(""),
    consent_public: z.boolean().default(false),
  })
  .strict();

export const submitSessionReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => submitInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { error } = await supabase.rpc("submit_session_review", {
      _session_id: data.session_id,
      _stars: data.stars,
      _tags: data.tags,
      _review_text: data.review_text,
      _consent_public: data.consent_public,
    });
    // The RPC raises with the codes above; pass them through so the UI can map
    // one to a sentence instead of showing a Postgres string.
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const listInput = z.object({ session_id: z.string().uuid() }).strict();

/**
 * Reviews the public may see: visible, and the reviewer consented. Staff and
 * the reviewer's own row are readable through RLS, but this projection is the
 * one the session page and the recap aggregate use, so it must never widen.
 */
export const listPublicSessionReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => listInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("session_reviews")
      .select("id, stars, tags, review_text, created_at, host_reply, host_replied_at")
      .eq("session_id", data.session_id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return { reviews: rows ?? [] };
  });

const recapInput = z.object({ session_id: z.string().uuid() }).strict();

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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: session, error: sessionError } = await (supabaseAdmin as any)
      .from("sessions")
      .select("id, title, start_at, end_at, venue_name, city, recap_text")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessionError) throw new Error(sessionError.message);
    if (!session) return null;

    // Only reviews the reviewer consented to publish, and only visible ones.
    const { data: reviews, error: reviewError } = await (supabaseAdmin as any)
      .from("session_reviews")
      .select("id, stars, review_text, created_at")
      .eq("session_id", data.session_id)
      .eq("status", "visible")
      .eq("consent_public", true)
      .order("created_at", { ascending: false })
      .limit(100);
    if (reviewError) throw new Error(reviewError.message);

    // Photos live in the session gallery album (T182 writes them there).
    const { count: photoCount } = await (supabaseAdmin as any)
      .from("gallery_photos")
      .select("id", { count: "exact", head: true })
      .eq("session_id", data.session_id);

    const writeUp = String((session as any).recap_text ?? "");
    const writeUpWords = writeUp.trim() ? writeUp.trim().split(/\s+/).length : 0;

    return {
      session: {
        id: (session as any).id,
        title: (session as any).title ?? "Session",
        start_at: (session as any).start_at ?? null,
        end_at: (session as any).end_at ?? null,
        venue_name: (session as any).venue_name ?? null,
        city: (session as any).city ?? null,
      },
      reviews: (reviews ?? []) as Array<{
        id: string;
        stars: number;
        review_text: string;
        created_at: string;
      }>,
      writeUp,
      writeUpWords,
      photoCount: photoCount ?? 0,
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
