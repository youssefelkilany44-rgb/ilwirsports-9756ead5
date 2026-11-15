/**
 * Spec 023 FR-023 / T25b — the Reviews section under a session article, the
 * server-side visibility filter it depends on, and the SportsEvent JSON-LD that
 * a session article carries. Every fact asserted here must come from a real
 * session row; nothing is invented and no aggregateRating is ever emitted.
 */
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import { SessionReviewsSection } from "@/components/articles/SessionReviewsSection";
import { buildSessionEventJsonLd } from "@/lib/session-article/event-jsonld";
import { Route as BlogSlugRoute } from "@/routes/blog.$slug";

const mocks = vi.hoisted(() => ({
  listPublicSessionReviews: vi.fn(),
  db: null as null | { state: { sessions: any[]; reviews: any[] }; client: any },
}));

vi.mock("@/lib/session-reviews.functions", () => ({
  listPublicSessionReviews: (...args: unknown[]) => mocks.listPublicSessionReviews(...args),
  listPublicSessionPhotos: vi.fn().mockResolvedValue({ photos: [], count: 0 }),
  getOwnSessionReview: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/hooks/use-session-public-refresh", () => ({ useSessionPublicRefresh: vi.fn() }));
vi.mock("@/components/reviews/OwnSessionReview", () => ({ OwnSessionReview: () => null }));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ to, params, children, ...rest }: any) => {
    const href = String(to).replace("$slug", String(params?.slug ?? ""));
    return (
      <a href={href.replace("/session_/", "/session/")} {...rest}>
        {children}
      </a>
    );
  },
  notFound: () => new Error("notFound"),
}));

// In-memory supabaseAdmin double: applies the real .eq() filters the server
// function sends, so the visibility rules are tested on behaviour, not on the
// shape of the call.
vi.mock("@/integrations/supabase/client.server", () => ({
  get supabaseAdmin() {
    return mocks.db!.client;
  },
}));

function makeDb(sessions: any[], reviews: any[]) {
  const state = { sessions, reviews };
  const from = (table: string) => {
    let rows: any[] =
      table === "sessions"
        ? state.sessions.slice()
        : table === "session_reviews"
          ? state.reviews.slice()
          : [];
    let columns: string[] | null = null;
    const project = (list: any[]) =>
      columns ? list.map((r) => Object.fromEntries(columns!.map((c) => [c, r[c]]))) : list;
    const builder: any = {
      select(cols: string) {
        columns = cols.split(",").map((c) => c.trim());
        return builder;
      },
      eq(col: string, val: unknown) {
        rows = rows.filter((r) => r[col] === val);
        return builder;
      },
      order: () => builder,
      limit(n: number) {
        rows = rows.slice(0, n);
        return builder;
      },
      // PostgREST range is inclusive on both ends.
      range(from: number, to: number) {
        rows = rows.slice(from, to + 1);
        return builder;
      },
      maybeSingle: () => Promise.resolve({ data: project(rows)[0] ?? null, error: null }),
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        return Promise.resolve({ data: project(rows), error: null }).then(resolve, reject);
      },
    };
    return builder;
  };
  return { state, client: { from: vi.fn(from) } };
}

const PUBLIC_SESSION = "11111111-1111-4111-8111-111111111111";
const PRIVATE_SESSION = "22222222-2222-4222-8222-222222222222";
const OTHER_SESSION = "33333333-3333-4333-8333-333333333333";

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function review(overrides: Record<string, unknown> = {}) {
  return {
    id: "r1",
    stars: 4,
    tags: [],
    review_text: "Well run, friendly host.",
    created_at: "2026-10-10T10:00:00.000Z",
    host_reply: null,
    host_replied_at: null,
    reviewer_kind: "verified",
    verified_attendance: true,
    guest_name: null,
    ...overrides,
  };
}

beforeEach(() => {
  mocks.listPublicSessionReviews.mockReset();
});

afterEach(() => cleanup());

describe("FR-023 SessionReviewsSection states", () => {
  it("shows a loading state while the reviews are fetched", () => {
    mocks.listPublicSessionReviews.mockReturnValue(new Promise(() => {}));
    renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );
    expect(screen.getByRole("heading", { name: "Reviews" })).toBeInTheDocument();
    expect(screen.getAllByRole("status").some(node => /loading reviews/i.test(node.textContent ?? ""))).toBe(true);
  });

  it("renders stars with a text alternative, the verified badge and the display name", async () => {
    mocks.listPublicSessionReviews.mockResolvedValue({
      reviews: [
        review({ id: "a", stars: 5, review_text: "Great pace." }),
        review({
          id: "b",
          stars: 3,
          verified_attendance: false,
          reviewer_kind: "guest",
          guest_name: "Amir",
          review_text: "Good value.",
          created_at: "2026-10-09T10:00:00.000Z",
        }),
      ],
    });
    renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );

    expect(await screen.findByRole("img", { name: "5 out of 5 stars" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "3 out of 5 stars" })).toBeInTheDocument();
    expect(screen.getByText("Great pace.")).toBeInTheDocument();
    expect(screen.getByText("Amir")).toBeInTheDocument();
    // Only the attendee with verified_attendance gets the badge.
    expect(screen.getAllByText("Verified attendee")).toHaveLength(1);
  });

  it("lists the newest review first even when the rows arrive unsorted", async () => {
    mocks.listPublicSessionReviews.mockResolvedValue({
      reviews: [
        review({ id: "old", review_text: "Older text", created_at: "2026-10-01T10:00:00.000Z" }),
        review({ id: "new", review_text: "Newer text", created_at: "2026-10-20T10:00:00.000Z" }),
      ],
    });
    const { container } = renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );
    await screen.findByText("Newer text");
    const items = Array.from(container.querySelectorAll("li")).map((li) => li.textContent ?? "");
    expect(items[0]).toContain("Newer text");
    expect(items[1]).toContain("Older text");
  });

  it("asks the server for ten reviews at a time and appends the next page on Show more", async () => {
    const page = (start: number, count: number, hasMore: boolean) => ({
      reviews: Array.from({ length: count }, (_, i) =>
        review({
          id: `r${start + i}`,
          review_text: `Review number ${start + i}`,
          created_at: `2026-10-${String(start + i + 1).padStart(2, "0")}T10:00:00.000Z`,
        }),
      ),
      hasMore,
      nextOffset: hasMore ? start + count : null,
      aggregateRating: { reviewCount: 12, ratingValue: 4.5 },
    });
    mocks.listPublicSessionReviews
      .mockResolvedValueOnce(page(0, 10, true))
      .mockResolvedValueOnce(page(10, 2, false));

    const { container } = renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );
    await screen.findByText("Review number 0");
    expect(container.querySelectorAll("li")).toHaveLength(10);
    expect(mocks.listPublicSessionReviews).toHaveBeenCalledWith({
      data: { session_id: "s1", offset: 0, limit: 10 },
    });

    fireEvent.click(screen.getByRole("button", { name: /show more reviews/i }));
    await waitFor(() => expect(container.querySelectorAll("li")).toHaveLength(12));
    // The second page is a real server read at offset 10 — not a client-side slice.
    expect(mocks.listPublicSessionReviews).toHaveBeenLastCalledWith({
      data: { session_id: "s1", offset: 10, limit: 10 },
    });
    expect(screen.queryByRole("button", { name: /show more reviews/i })).toBeNull();
  });

  it("keeps the loaded page visible when the next page fails, and retries it in place", async () => {
    const first = {
      reviews: Array.from({ length: 10 }, (_, i) =>
        review({ id: `p${i}`, review_text: `Kept review ${i}` }),
      ),
      hasMore: true,
      nextOffset: 10,
      aggregateRating: { reviewCount: 11, ratingValue: 4 },
    };
    const second = {
      reviews: [review({ id: "p10", review_text: "Recovered review" })],
      hasMore: false,
      nextOffset: null,
      aggregateRating: { reviewCount: 11, ratingValue: 4 },
    };
    mocks.listPublicSessionReviews
      .mockResolvedValueOnce(first)
      .mockRejectedValueOnce(new Error("permission denied for table session_reviews"))
      .mockResolvedValueOnce(second);

    const { container } = renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );
    await screen.findByText("Kept review 0");

    fireEvent.click(screen.getByRole("button", { name: /show more reviews/i }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Reviews could not load right now.");
    expect(alert).not.toHaveTextContent(/permission denied/i);
    // The page already on screen is not thrown away by a failed next page.
    expect(container.querySelectorAll("li")).toHaveLength(10);
    expect(screen.getByText("Kept review 0")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Recovered review")).toBeInTheDocument();
    expect(container.querySelectorAll("li")).toHaveLength(11);
    expect(screen.queryByRole("button", { name: /show more reviews/i })).toBeNull();
  });

  it("empty state for an ENDED session offers the first-review link to the slug review route", async () => {
    mocks.listPublicSessionReviews.mockResolvedValue({ reviews: [] });
    renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );

    const link = await screen.findByRole("link", {
      name: "Played in this session? Leave the first review",
    });
    expect(link).toHaveAttribute("href", "/session/sat-futsal/review");
  });

  it("empty state for an UPCOMING session is read-only, with no review link", async () => {
    mocks.listPublicSessionReviews.mockResolvedValue({ reviews: [] });
    renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded={false} />,
    );
    expect(await screen.findByText(/no reviews yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /leave the first review/i })).toBeNull();
  });

  it("error state explains the failure in short human copy and retries on demand", async () => {
    mocks.listPublicSessionReviews
      .mockRejectedValueOnce(new Error("permission denied for table session_reviews"))
      .mockResolvedValueOnce({ reviews: [review({ review_text: "Back again." })] });
    renderWithClient(
      <SessionReviewsSection sessionId="s1" sessionSlug="sat-futsal" sessionEnded />,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Reviews could not load right now.");
    expect(alert).not.toHaveTextContent(/permission denied/i);

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Back again.")).toBeInTheDocument();
  });
});

describe("FR-023 visibility filter on listPublicSessionReviews", () => {
  // The server reader intentionally fails closed without configured service keys.
  // This in-memory Supabase test double must enable that branch with dummy values.
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://unit-test.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-only");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("returns only visible + consented reviews of a public session", async () => {
    const sessions = [
      { id: PUBLIC_SESSION, visibility: "public" },
      { id: PRIVATE_SESSION, visibility: "private" },
    ];
    const reviews = [
      {
        ...review({ id: "keep" }),
        session_id: PUBLIC_SESSION,
        status: "visible",
        consent_public: true,
      },
      {
        ...review({ id: "no-consent" }),
        session_id: PUBLIC_SESSION,
        status: "visible",
        consent_public: false,
      },
      {
        ...review({ id: "hidden" }),
        session_id: PUBLIC_SESSION,
        status: "hidden",
        consent_public: true,
      },
      {
        ...review({ id: "deleted" }),
        session_id: PUBLIC_SESSION,
        status: "soft_deleted",
        consent_public: true,
      },
      {
        ...review({ id: "other" }),
        session_id: OTHER_SESSION,
        status: "visible",
        consent_public: true,
      },
      {
        ...review({ id: "private-keep" }),
        session_id: PRIVATE_SESSION,
        status: "visible",
        consent_public: true,
      },
    ];
    mocks.db = makeDb(sessions, reviews);
    const actual: any = await vi.importActual("@/lib/session-reviews.functions");

    const ok = await actual.listPublicSessionReviews({ data: { session_id: PUBLIC_SESSION } });
    expect(ok.reviews.map((r: { id: string }) => r.id)).toEqual(["keep"]);
    // The public payload never carries moderation or consent columns.
    expect(ok.reviews[0]).not.toHaveProperty("status");
    expect(ok.reviews[0]).not.toHaveProperty("consent_public");
    expect(ok.reviews[0]).not.toHaveProperty("session_id");

    // A private session never lists its reviews, even to someone holding its id.
    const privOut = await actual.listPublicSessionReviews({
      data: { session_id: PRIVATE_SESSION },
    });
    expect(privOut.reviews).toEqual([]);
    expect(privOut.hasMore).toBe(false);
    expect(privOut.aggregateRating.reviewCount).toBe(0);
  });

  it("pages with offset/limit, reports hasMore, and keeps the aggregate over every row", async () => {
    const sessions = [{ id: PUBLIC_SESSION, visibility: "public" }];
    const reviews = Array.from({ length: 12 }, (_, i) => ({
      ...review({ id: `r${String(i).padStart(2, "0")}`, stars: 5 }),
      session_id: PUBLIC_SESSION,
      status: "visible",
      consent_public: true,
      created_at: `2026-10-${String(i + 1).padStart(2, "0")}T10:00:00.000Z`,
    }));
    mocks.db = makeDb(sessions, reviews);
    const actual: any = await vi.importActual("@/lib/session-reviews.functions");

    const first = await actual.listPublicSessionReviews({
      data: { session_id: PUBLIC_SESSION, offset: 0, limit: 10 },
    });
    expect(first.reviews).toHaveLength(10);
    expect(first.hasMore).toBe(true);
    expect(first.nextOffset).toBe(10);
    // The rating is a fact about the session, not about the page in front of you.
    expect(first.aggregateRating).toEqual({ reviewCount: 12, ratingValue: 5 });

    const second = await actual.listPublicSessionReviews({
      data: { session_id: PUBLIC_SESSION, offset: 10, limit: 10 },
    });
    expect(second.reviews).toHaveLength(2);
    expect(second.hasMore).toBe(false);
    expect(second.nextOffset).toBeNull();
    expect(second.aggregateRating).toEqual({ reviewCount: 12, ratingValue: 5 });

    // Default page is 10, so a caller that sends no paging gets the first ten.
    const noPaging = await actual.listPublicSessionReviews({
      data: { session_id: PUBLIC_SESSION },
    });
    expect(noPaging.reviews).toHaveLength(10);
    expect(noPaging.hasMore).toBe(true);
  });
});

describe("FR-023 SportsEvent JSON-LD is built only from real session facts", () => {
  const base = {
    url: "https://ilwirsports.app/blog/sat-futsal-at-venue-kl",
    name: "Saturday Futsal 5v5",
    sport: "Futsal",
    startAt: "2026-10-31T10:00:00+08:00",
    endAt: "2026-10-31T12:00:00+08:00",
    venueName: "Padang Court",
    venueAddress: "12 Jalan Contoh, Kuala Lumpur",
    city: "Kuala Lumpur",
    cancelled: false,
    feeCents: 2000,
    currency: "MYR",
  };

  it("emits a scheduled SportsEvent with the real name, dates, place and organizer", () => {
    const ld: any = buildSessionEventJsonLd(base);
    expect(ld["@type"]).toBe("SportsEvent");
    expect(ld.name).toBe("Saturday Futsal 5v5");
    expect(ld.sport).toBe("Futsal");
    expect(ld.startDate).toBe("2026-10-31T10:00:00+08:00");
    expect(ld.endDate).toBe("2026-10-31T12:00:00+08:00");
    expect(ld.eventStatus).toBe("https://schema.org/EventScheduled");
    expect(ld.url).toBe(base.url);
    expect(ld.location).toEqual({
      "@type": "Place",
      name: "Padang Court",
      address: {
        "@type": "PostalAddress",
        streetAddress: "12 Jalan Contoh, Kuala Lumpur",
        addressLocality: "Kuala Lumpur",
      },
    });
    expect(ld.organizer).toEqual({
      "@type": "Organization",
      name: "ILWIR SPORTS",
      url: "https://ilwirsports.app",
    });
  });

  it("a cancelled session is EventCancelled", () => {
    const ld: any = buildSessionEventJsonLd({ ...base, cancelled: true });
    expect(ld.eventStatus).toBe("https://schema.org/EventCancelled");
  });

  it("omits offers when no real fee is known, when the session is free, or when the currency is not MYR", () => {
    expect(buildSessionEventJsonLd({ ...base, feeCents: null })).not.toHaveProperty("offers");
    expect(buildSessionEventJsonLd({ ...base, feeCents: 0 })).not.toHaveProperty("offers");
    expect(buildSessionEventJsonLd({ ...base, currency: null })).not.toHaveProperty("offers");
    expect(buildSessionEventJsonLd({ ...base, currency: "USD" })).not.toHaveProperty("offers");
  });

  it("adds a MYR offer only for a real paid fee", () => {
    const ld: any = buildSessionEventJsonLd(base);
    expect(ld.offers).toEqual({
      "@type": "Offer",
      price: 20,
      priceCurrency: "MYR",
      url: base.url,
    });
  });

  it("omits location fields that are not known instead of inventing a venue", () => {
    const ld: any = buildSessionEventJsonLd({
      ...base,
      venueName: null,
      venueAddress: null,
      city: null,
    });
    expect(ld).not.toHaveProperty("location");
    const cityOnly: any = buildSessionEventJsonLd({ ...base, venueName: null, venueAddress: null });
    expect(cityOnly.location).toEqual({
      "@type": "Place",
      address: { "@type": "PostalAddress", addressLocality: "Kuala Lumpur" },
    });
  });

  it("returns null without a valid start date, because startDate is required", () => {
    expect(buildSessionEventJsonLd({ ...base, startAt: null })).toBeNull();
    expect(buildSessionEventJsonLd({ ...base, startAt: "not-a-date" })).toBeNull();
  });

  it("never emits aggregateRating (spec 022 FR-073 owns it)", () => {
    const serialized = JSON.stringify(buildSessionEventJsonLd(base));
    expect(serialized).not.toMatch(/aggregateRating/);
    expect(serialized).not.toMatch(/"review"/);
  });
});

describe("FR-023 blog.$slug emits the SportsEvent only for session articles", () => {
  const base = {
    title: "Saturday Futsal 5v5 — Futsal at Padang Court, Kuala Lumpur",
    excerpt: "Excerpt",
    hero_url: null,
    published_at: "2026-10-20T00:00:00.000Z",
    updated_at: null,
    author_name: "ILWIR SPORTS",
    faq: [],
    related: [],
    rails: null,
    is_unenriched_product_article: false,
    is_session_article_noindex: false,
    session_id: null,
    session_slug: null,
    session_ended: false,
    session_event: null,
  };
  const eventFacts = {
    name: "Saturday Futsal 5v5",
    sport: "Futsal",
    startAt: "2026-10-31T10:00:00+08:00",
    endAt: null,
    venueName: "Padang Court",
    venueAddress: null,
    city: "Kuala Lumpur",
    cancelled: false,
    feeCents: null,
    currency: null,
  };

  function ldScripts(loaderData: Record<string, unknown>) {
    const head = (BlogSlugRoute as any).options.head;
    const result = head({ params: { slug: "sat-futsal" }, loaderData, match: {} });
    return (result.scripts ?? [])
      .filter((s: { type?: string }) => s.type === "application/ld+json")
      .map((s: { children: string }) => JSON.parse(s.children));
  }

  it("a normal article carries no SportsEvent", () => {
    const types = ldScripts(base).flatMap((ld: any) => ld["@graph"].map((n: any) => n["@type"]));
    expect(types).not.toContain("SportsEvent");
  });

  it("a session article adds one SportsEvent node beside the existing article graph", () => {
    const scripts = ldScripts({
      ...base,
      session_id: "s1",
      session_slug: "sat-futsal",
      session_event: eventFacts,
    });
    expect(scripts).toHaveLength(2);
    const event = scripts[1];
    expect(event["@type"]).toBe("SportsEvent");
    expect(event.name).toBe("Saturday Futsal 5v5");
    expect(event.url).toBe("https://ilwirsports.app/blog/sat-futsal");
  });
});
