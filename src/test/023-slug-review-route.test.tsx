import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  previewSessionBySlug: vi.fn(),
  getSessionDetail: vi.fn(),
  getSessionReviewState: vi.fn(),
  getRecapPublicData: vi.fn(),
  getPublicArticle: vi.fn(),
  submitSessionReview: vi.fn(),
  submitGuestSessionReview: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/lib/slug.functions", () => ({ previewSessionBySlug: mocks.previewSessionBySlug }));
vi.mock("@/lib/sessions.functions", () => ({ getSessionDetail: mocks.getSessionDetail }));
vi.mock("@/lib/admin-articles.functions", () => ({ getPublicArticle: mocks.getPublicArticle }));
vi.mock("@/lib/session-reviews.functions", () => ({
  getSessionReviewState: mocks.getSessionReviewState,
  getRecapPublicData: mocks.getRecapPublicData,
  reviewRefusalMessage: (code: string) => code,
  submitSessionReview: mocks.submitSessionReview,
  submitGuestSessionReview: mocks.submitGuestSessionReview,
}));
vi.mock("@/lib/review-photos", () => ({ uploadReviewPhotosToGallery: vi.fn() }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/auth/turnstile-widget", () => ({
  TurnstileWidget: () => <div data-testid="turnstile-widget" />,
}));

import { Route, SessionSlugReviewContent } from "@/routes/session_.$slug.review";

const SESSION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const slug = "saturday-futsal-kl";

function loader() {
  return (Route.options as any).loader as (args: { params: { slug: string } }) => Promise<any>;
}

function mountReview(sessionId: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionSlugReviewContent sessionId={sessionId} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.previewSessionBySlug.mockResolvedValue({
    found: true,
    id: SESSION_ID,
    title: "Saturday Futsal KL",
  });
  mocks.getSessionDetail.mockResolvedValue({
    session: { id: SESSION_ID, title: "Saturday Futsal KL", end_at: new Date(Date.now() - 3_600_000).toISOString(), status: "live", visibility: "public", sports: { name: "Futsal" } },
  });
  mocks.getSessionReviewState.mockResolvedValue({ isHost: false, canReview: false, alreadyReviewed: false });
  mocks.getRecapPublicData.mockResolvedValue(null);
  mocks.getPublicArticle.mockResolvedValue(null);
});

afterEach(() => cleanup());

describe("Spec 023 public slug review route", () => {
  it("loads a known slug and renders the existing review form for its session", async () => {
    const data = await loader()({ params: { slug } });

    expect(data).toMatchObject({ sessionId: SESSION_ID, title: "Saturday Futsal KL" });
    expect(mocks.previewSessionBySlug).toHaveBeenCalledWith({ data: { slug } });

    mountReview(data.sessionId);
    expect(await screen.findByRole("form", { name: /session review/i })).toBeInTheDocument();
  });

  it("SSR-loads the complete published article on the human-readable share URL", async () => {
    mocks.getRecapPublicData.mockResolvedValue({
      session: { title: "Saturday Futsal KL", visibility: "public" },
      writeUp: "Public host recap",
      reviews: [],
      story: {
        lookup: "found",
        article_status: "live_noindex",
        article_url: "https://ilwirsports.app/blog/saturday-futsal-kl-story",
      },
    });
    mocks.getPublicArticle.mockResolvedValue({
      title: "Saturday Futsal KL full story",
      body_md: "## Verified session facts\n\nA complete, already published article.",
      is_session_article_noindex: true,
    });
    const data = await loader()({ params: { slug } });
    expect(data.storySlug).toBe("saturday-futsal-kl-story");
    expect(data.article?.body_md).toContain("A complete, already published article.");
    expect(mocks.getRecapPublicData).toHaveBeenCalledWith({ data: { session_id: SESSION_ID } });
    expect(mocks.getPublicArticle).toHaveBeenCalledWith({ data: { slug: "saturday-futsal-kl-story" } });
    const head = (Route.options as any).head({ loaderData: data });
    expect(head.links).toContainEqual({
      rel: "canonical", href: "https://ilwirsports.app/blog/saturday-futsal-kl-story",
    });
    expect(head.meta).toContainEqual({ name: "robots", content: "noindex,follow" });
  });

  it("keeps draft sessions out of the public article SSR loader", async () => {
    mocks.getRecapPublicData.mockResolvedValue({
      session: { title: "Saturday Futsal KL" },
      story: { lookup: "found", article_status: "private_draft", article_url: null },
    });
    const data = await loader()({ params: { slug } });
    expect(data.article).toBeNull();
    expect(data.storySlug).toBeNull();
    expect(mocks.getPublicArticle).not.toHaveBeenCalled();
  });

  it("renders not-found copy for an unknown slug", async () => {
    mocks.previewSessionBySlug.mockResolvedValue({ found: false });
    await expect(loader()({ params: { slug: "retired-session" } })).rejects.toBeTruthy();

    const NotFound = (Route.options as any).notFoundComponent as ComponentType;
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: /this session no longer exists/i })).toBeInTheDocument();
  });

  it("builds the review page title from the session title", () => {
    const head = (Route.options as any).head as (args: { loaderData: { title: string } }) => any;
    expect(head({ loaderData: { title: "Saturday Futsal KL" } }).meta).toContainEqual({
      title: "Review · Saturday Futsal KL — ILWIR SPORTS",
    });
  });
});
