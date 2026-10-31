// @vitest-environment happy-dom
/**
 * 027 T039 (US6): the recap reaches the automatic story or says why it cannot.
 *
 * Five honest outcomes, one per state the public recap can be in: a published story (indexed or
 * not), still being prepared, a private draft, no story at all, and a lookup that failed. A private
 * draft never yields a public URL, and the old admin-only "Turn into article" action is gone.
 *
 * Rendered DOM in happy-dom, plus a source assertion for the route wiring that this file cannot
 * mount. The deployed page is separate proof (T045).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { RecapStoryLink } from "@/components/reviews/RecapStoryLink";
import { recapStoryView, type RecapStorySummary } from "@/lib/recap-story";
import { loadSessionArticleRowOutcome } from "@/lib/session-article/lookup.server";

const STORY_URL = "https://ilwirsports.app/blog/futsal-night-kuala-lumpur";

afterEach(cleanup);

function summary(over: Partial<RecapStorySummary> = {}): RecapStorySummary {
  return {
    lookup: "found",
    article_status: "live_indexed",
    article_url: STORY_URL,
    ...over,
  };
}

describe("recapStoryView: one outcome per state", () => {
  it("maps an indexed published story to a public link", () => {
    expect(recapStoryView(summary())).toEqual({
      kind: "public",
      url: STORY_URL,
      noindex: false,
    });
  });

  it("maps a published but noindex story to a public link that says it is not in search", () => {
    expect(
      recapStoryView(summary({ article_status: "live_noindex", index_reason: "too_few_reviews" })),
    ).toEqual({ kind: "public", url: STORY_URL, noindex: true });
  });

  it("maps a pending story to pending, with no link", () => {
    expect(recapStoryView(summary({ article_status: "pending", article_url: null }))).toEqual({
      kind: "pending",
    });
  });

  it("maps a private draft to private, never to a URL", () => {
    const view = recapStoryView(summary({ article_status: "private_draft", article_url: null }));
    expect(view).toEqual({ kind: "private" });
    expect(JSON.stringify(view)).not.toContain("/blog/");
  });

  it("maps an absent story to absent", () => {
    expect(recapStoryView(summary({ article_status: "none", article_url: null }))).toEqual({
      kind: "absent",
    });
  });

  it("maps a failed lookup to failed, not to absent", () => {
    expect(
      recapStoryView(summary({ lookup: "failed", article_status: "none", article_url: null })),
    ).toEqual({ kind: "failed" });
    expect(recapStoryView(undefined)).toEqual({ kind: "failed" });
  });
});

describe("loadSessionArticleRowOutcome: failed is not absent", () => {
  function client(result: { data?: unknown; error?: unknown } | Error) {
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              if (result instanceof Error) throw result;
              return result;
            },
          }),
        }),
      }),
    } as never;
  }

  it("returns found with the row", async () => {
    const row = { id: "a1", slug: "futsal-night", status: "published" };
    await expect(
      loadSessionArticleRowOutcome(client({ data: row, error: null }), "s1"),
    ).resolves.toEqual({ state: "found", row });
  });

  it("returns absent when there is no row", async () => {
    await expect(
      loadSessionArticleRowOutcome(client({ data: null, error: null }), "s1"),
    ).resolves.toEqual({ state: "absent" });
  });

  it("returns failed for a query error", async () => {
    await expect(
      loadSessionArticleRowOutcome(client({ data: null, error: { message: "boom" } }), "s1"),
    ).resolves.toEqual({ state: "failed" });
  });

  it("returns failed for a thrown error", async () => {
    await expect(loadSessionArticleRowOutcome(client(new Error("network")), "s1")).resolves.toEqual(
      { state: "failed" },
    );
  });
});

describe("RecapStoryLink: rendered outcome", () => {
  it("links to the published story", () => {
    render(<RecapStoryLink story={summary()} />);
    const link = screen.getByRole("link", { name: /read the full story/i });
    expect(link).toHaveAttribute("href", STORY_URL);
  });

  it("says a noindex story is not listed in search", () => {
    render(<RecapStoryLink story={summary({ article_status: "live_noindex" })} />);
    expect(screen.getByRole("link", { name: /read the full story/i })).toHaveAttribute(
      "href",
      STORY_URL,
    );
    expect(screen.getByText(/not listed in search/i)).toBeInTheDocument();
  });

  it("shows a pending message and no link", () => {
    render(<RecapStoryLink story={summary({ article_status: "pending", article_url: null })} />);
    expect(screen.getByText(/being prepared/i)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows a private message, no link and no blog URL anywhere in the DOM", () => {
    const { container } = render(
      <RecapStoryLink story={summary({ article_status: "private_draft", article_url: null })} />,
    );
    expect(screen.getByText(/not public yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(container.innerHTML).not.toContain("/blog/");
  });

  it("shows an absent message and no link", () => {
    render(<RecapStoryLink story={summary({ article_status: "none", article_url: null })} />);
    expect(screen.getByText(/no full story yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("offers a retry when the lookup failed, and never claims there is no story", () => {
    const onRetry = vi.fn();
    render(
      <RecapStoryLink
        story={summary({ lookup: "failed", article_status: "none", article_url: null })}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText(/couldn't check for the full story/i)).toBeInTheDocument();
    expect(screen.queryByText(/no full story yet/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("never renders the old admin-only article action", () => {
    const { container } = render(<RecapStoryLink story={summary()} />);
    expect(container.textContent ?? "").not.toMatch(/turn into article/i);
    expect(screen.queryByRole("button", { name: /turn into article/i })).toBeNull();
  });
});

describe("route wiring: the manual draft action is gone", () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, "../routes/sessions_.$sessionId.recap.tsx"),
    "utf8",
  );

  it("does not import or call the manual article creation path", () => {
    expect(source).not.toContain("createRecapArticle");
    expect(source).not.toContain("Turn into article");
    expect(source).not.toContain("useIsAdmin");
  });

  it("renders the automatic story block from the loader", () => {
    expect(source).toContain("RecapStoryLink");
    expect(source).toContain("story={loaderData.story}");
  });

  it("the public recap payload carries the story lookup outcome", () => {
    const payload = fs.readFileSync(
      path.resolve(__dirname, "../lib/session-reviews.functions.ts"),
      "utf8",
    );
    expect(payload).toContain("loadSessionArticleRowOutcome");
    expect(payload).toMatch(/\n\s+story,/);
  });
});
