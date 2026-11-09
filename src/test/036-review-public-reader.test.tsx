import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SessionReviewPublicReader } from "@/components/reviews/SessionReviewPublicReader";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
afterEach(cleanup);

describe("Spec 036 public reading area on session review link", () => {
  it("renders public, fact-backed session copy before the feedback CTA", () => {
    render(
      <SessionReviewPublicReader
        sessionId={ID}
        sessionTitle="Fun under the Sun"
        publicArticle={{ title: "Full matchday report", body_md: "## The match\n\nThis is the entire published matchday story, not only a link.", author_byline: "ILWIR Editorial" }}
        recap={{
          session: {
            title: "Fun under the Sun 11vs11",
            start_at: "2026-11-08T06:00:00Z",
            end_at: "2026-11-08T08:00:00Z",
            venue_name: "The Campus Ampang",
            city: "Ampang",
          },
          writeUp: "A friendly match with a host-submitted session report.",
          reviews: [{ id: "1", stars: 5, review_text: "Good team spirit." }],
          story: {
            lookup: "found",
            article_status: "live_noindex",
            article_url: "https://ilwirsports.app/blog/fun-under-the-sun-11vs11-social-football",
          },
        }}
      />,
    );
    expect(screen.getByRole("article", { name: /public session story/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /fun under the sun 11vs11/i })).toBeInTheDocument();
    expect(screen.getByText(/friendly match with a host-submitted/i)).toBeInTheDocument();
    expect(screen.getByText(/good team spirit/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /full matchday report/i })).toBeInTheDocument();
    expect(screen.getByText(/entire published matchday story/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view the session recap/i })).toHaveAttribute("href", `/sessions/${ID}/recap`);
    expect(screen.getByRole("link", { name: /read the full article/i })).toHaveAttribute("href", "https://ilwirsports.app/blog/fun-under-the-sun-11vs11-social-football");
    expect(screen.getByText(/has not met the public search-indexing gate/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /share your review/i })).toHaveAttribute("href", "#leave-review");
  });

  it("fails closed on a private, unavailable or failed recap", () => {
    render(<SessionReviewPublicReader sessionId={ID} sessionTitle="Private session" recap={null} />);
    expect(screen.getByText(/public matchday report is not available/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /view the session recap/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /read the full article/i })).not.toBeInTheDocument();
  });

  it("never links to a non-public draft, even with a public recap", () => {
    render(
      <SessionReviewPublicReader
        sessionId={ID}
        sessionTitle="Evening game"
        recap={{
          session: { title: "Evening game" },
          writeUp: "",
          reviews: [],
          story: { lookup: "found", article_status: "private_draft", article_url: null },
        }}
      />,
    );
    expect(screen.getByText(/host has not added a written match report/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /read the full article/i })).not.toBeInTheDocument();
  });
});
