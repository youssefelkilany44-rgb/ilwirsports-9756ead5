import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(path, "utf8");
const routeTree = source("src/routeTree.gen.ts");
const legacy = source("src/routes/join_.$slug.review.tsx");
const reader = source("src/components/reviews/SessionReviewPublicReader.tsx");
const reviewRoute = source("src/routes/sessions_.$sessionId.review.tsx");
const history = source("src/routes/_tabs.sessions.tsx");
const form = source("src/components/reviews/SessionReviewForm.tsx");

describe("Spec036 A76-A81 owner annotations — review route and clarity", () => {
  it("registers a real legacy /join/:slug/review route", () => {
    expect(routeTree).toContain("'/join/$slug/review'");
    expect(legacy).toContain('createFileRoute("/join_/$slug/review")');
    expect(legacy).toContain("previewSessionBySlug");
    expect(legacy).toContain('to: "/sessions/$sessionId/review"');
    expect(legacy).toContain("sessionId: result.id");
    expect(legacy).toContain("replace: true");
    expect(legacy).not.toContain(".from(\"session_participants\")");
  });

  it("keeps a failed slug lookup retryable without redirecting to another repeat", () => {
    expect(legacy).toContain('state: "retry" as const');
    expect(legacy).toContain('state: "missing" as const');
    expect(legacy).toContain("Try again");
    expect(legacy).not.toContain("findByTitle");
    expect(legacy).not.toContain("recurrence_parent_id");
  });

  it("uses immutable session IDs on ended History actions and excludes cancelled rows", () => {
    expect(history).toContain('data-testid="history-session-review-actions"');
    expect(history).toContain("isPast && !isCancelled && s?.id");
    expect(history).toContain("encodeURIComponent(s.id)");
    expect(history).toContain('href={`${reviewPath}#leave-review`}');
    expect(history).toContain("Copy player review invitation");
    expect(history).toContain("await copyTextWithFallback(invitation)");
    expect(history).toContain("buildReviewWhatsAppMessage");
    expect(history).toContain("`/session/${encodeURIComponent(premiumSlug)}/review`");
    expect(history).toContain("Attendance and +40 XP require accepted proof.");
    expect(history).not.toContain("absolute bottom-3 right-3 z-40");
    expect(history).not.toContain("Earn +40 XP on review");
  });

  it("shows a shared copy invitation to hosts and non-host participants, keeping the participant review action", () => {
    const start = history.indexOf('data-testid="history-session-review-actions"');
    const end = history.indexOf('<span aria-live="polite"', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const actions = history.slice(start, end);
    expect(actions).toContain("Copy player review invitation");
    expect(actions).toContain("buildReviewWhatsAppMessage");
    expect(actions).toContain("setReviewLinkCopied(await copyTextWithFallback(invitation))");
    expect(actions).not.toContain("s.is_host ? (");
    expect(actions).toContain("{!s.is_host && (");
    expect(actions).toContain("Review session · Check XP");
    expect((actions.match(/<button\b/g) ?? []).length).toBe(1);
    expect((actions.match(/<a href=/g) ?? []).length).toBe(1);
  });

  it("places one set of recap/article links AFTER the review form, not before", () => {
    expect((reviewRoute.match(/<SessionReviewReadingLinks/g) ?? []).length).toBe(1);
    expect(reviewRoute.indexOf("<SessionReviewReadingLinks")).toBeGreaterThan(reviewRoute.indexOf("<SessionReviewDeepLinkSheet"));
    expect(reader).not.toContain('The full article is available to read but has not met the public search-indexing gate');
    expect(reader).toContain('export function SessionReviewReadingLinks');
    expect((reviewRoute.match(/aria-label="Session stories"/g) ?? []).length).toBe(0);
    expect(reader).toContain('aria-label="Session reading links"');
    expect(reviewRoute).toContain('name: "robots", content: "noindex,follow"');
  });

  it("illuminates all rating stars up to the selection but keeps a single pressed control", () => {
    expect(form).toContain("const lit = value <= stars");
    expect(form).toContain("const selected = value === stars");
    expect(form).toContain("aria-pressed={selected}");
    expect(form).toContain("drop-shadow");
    expect(form).toContain("min-h-11 min-w-11");
    expect(form).toContain("reduceMotion ? undefined");
    expect(form).not.toContain('aria-pressed={lit}');
  });

  it("retains auth, CAPTCHA-protected guest moderation and attendance safeguards", () => {
    expect(reviewRoute).toContain('reviewerKind="guest"');
    expect(reviewRoute).toContain("Guests can send a moderated review");
    expect(reviewRoute).toContain("An email address");
    expect(reviewRoute).toContain("submitGuestSessionReview");
    expect(reviewRoute).toContain("turnstile_token");
    expect(reviewRoute).toContain("getSessionReviewState");
    expect(legacy).not.toContain("supabaseAdmin");
  });
});
