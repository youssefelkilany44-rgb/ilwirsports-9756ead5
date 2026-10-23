import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import {
  articleCommentRefusalMessage,
  articleReactionLabel,
} from "@/lib/article-social.functions";

/**
 * T145 — the UI half of article social: reactions, rate-limited comments, and
 * the premium reading layout.
 *
 * Two decisions are worth stating before the assertions, because they are the
 * ones a reader would notice if they went wrong:
 *
 * 1. **The comments fragment is noindex.** `/blog/$slug/comments` exists so a
 *    comment thread can be loaded on its own — for a partial refresh, or for
 *    embedding. If it were indexable it would compete with the article it
 *    belongs to, and the article is what should win. The fragment is a view of
 *    the article, not a page of its own.
 * 2. **The rate limit is said out loud.** The RPC refuses a flood with a
 *    stable code. Silently swallowing that would make the form look broken;
 *    showing raw SQL would be worse. The copy names the limit.
 */
afterEach(() => cleanup());

describe("T145 comment refusals are said in sentences", () => {
  it("names the limit when the reader has hit it", () => {
    const msg = articleCommentRefusalMessage("comment_rate_limited");
    expect(msg).toMatch(/limit/i);
    expect(msg).not.toMatch(/_/);
  });

  it("asks for an account when one is required", () => {
    expect(articleCommentRefusalMessage("authentication_required")).toMatch(/sign in/i);
  });

  it("has a sentence for every refusal the RPC can raise", () => {
    for (const code of [
      "authentication_required",
      "comment_rate_limited",
      "published_article_required",
      "comment_text_not_allowed",
      "article_not_found",
    ]) {
      const msg = articleCommentRefusalMessage(code);
      expect(msg.length, code).toBeGreaterThan(10);
      expect(msg, code).not.toMatch(/_/);
    }
  });

  it("labels the reaction for both states", () => {
    expect(articleReactionLabel(0)).toMatch(/like/i);
    expect(articleReactionLabel(3)).toMatch(/3/);
  });
});

describe("T145 the comments fragment is a view, not a page", () => {
  const fragment = readFileSync(
    resolvePath(process.cwd(), "src/routes/blog.$slug.comments.tsx"),
    "utf8",
  );

  it("exists and refuses indexing", () => {
    expect(fragment).toMatch(/name:\s*"robots"/);
    expect(fragment).toMatch(/noindex/);
  });

  it("renders the comments for one article only", () => {
    expect(fragment).toContain("ArticleComments");
  });
});

describe("T145 the article page carries the social layer", () => {
  const route = readFileSync(resolvePath(process.cwd(), "src/routes/blog.$slug.tsx"), "utf8");

  it("mounts the reactions", () => {
    expect(route).toContain("ArticleReactions");
  });

  it("mounts the comments", () => {
    expect(route).toContain("ArticleComments");
  });

  it("keeps the editorial-policy link the coordinator added", () => {
    // AD T102 owns that link; RV took the file over but must not drop it.
    expect(route).toContain("/editorial-policy");
  });

  it("has the premium reading layout, not a bare article dump", () => {
    expect(route.toLowerCase()).toMatch(/reading|progress/);
  });
});

describe("T145 reactions behave", () => {
  it("renders the count and toggles on click", async () => {
    const { ArticleReactions } = await import("@/components/articles/ArticleSocial");
    const onToggle = vi.fn().mockResolvedValue({ reacted: true, count: 4 });
    render(<ArticleReactions articleId="a1" count={3} reacted={false} onToggle={onToggle} />);

    const button = screen.getByRole("button", { name: /like/i });
    expect(button).toHaveTextContent("3");
    button.click();
    await waitFor(() => expect(onToggle).toHaveBeenCalledWith("a1"));
  });
});
