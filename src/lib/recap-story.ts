/**
 * 027 T041/T042 — how a recap presents the session's automatic story.
 *
 * The story is generated automatically; the recap never creates one. What the recap may show
 * depends on three independent facts: whether the lookup worked, whether the article is
 * published, and whether it has a public slug. A failed lookup is NOT an absent story, and a
 * private draft never yields a URL.
 */
export type SessionArticleStatus =
  | "pending"
  | "live_noindex"
  | "live_indexed"
  | "private_draft"
  | "none";

export type RecapStoryLookup = "found" | "absent" | "failed";

/** What the public recap payload carries. No title, slug or draft body: the recap is public. */
export type RecapStorySummary = {
  lookup: RecapStoryLookup;
  article_status: SessionArticleStatus;
  article_url: string | null;
  index_reason?: string;
};

export type RecapStoryView =
  | { kind: "public"; url: string; noindex: boolean }
  | { kind: "pending" }
  | { kind: "private" }
  | { kind: "absent" }
  | { kind: "failed" };

export function recapStoryView(story: RecapStorySummary | null | undefined): RecapStoryView {
  if (!story || story.lookup === "failed") return { kind: "failed" };
  if (story.article_url) {
    return {
      kind: "public",
      url: story.article_url,
      noindex: story.article_status === "live_noindex",
    };
  }
  switch (story.article_status) {
    case "pending":
      return { kind: "pending" };
    case "private_draft":
      return { kind: "private" };
    default:
      return { kind: "absent" };
  }
}
