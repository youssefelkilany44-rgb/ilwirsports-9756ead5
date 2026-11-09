import { describe, expect, it } from "vitest";
import { publicReviewArticleAdSlot, isPublicReviewReaderPath } from "@/lib/article-review-ads";

const body = "A confirmed matchday report based entirely on public records. ".repeat(105);
const good = {
  article: { body_md: body, is_session_article_noindex: false },
  story: { article_status: "live_indexed", article_url: "https://ilwirsports.app/blog/real-football-recap" },
  config: { google_ad_enabled: true, google_ad_account_approved: true, google_ad_slot_id: "1234567890" },
};

describe("Spec 036 review public article AdSense boundaries", () => {
  it("accepts the canonical share slug and internal session UUID reader, never form-only or private routes", () => {
    expect(isPublicReviewReaderPath("/session/public-football-11v11/review")).toBe(true);
    expect(isPublicReviewReaderPath("/sessions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/review")).toBe(true);
    expect(isPublicReviewReaderPath("/session/public-football-11v11/review/")).toBe(true);
    expect(isPublicReviewReaderPath("/admin/session/x/review")).toBe(false);
    expect(isPublicReviewReaderPath("/session/x/review/submit")).toBe(false);
    expect(isPublicReviewReaderPath("/sessions/x/chat")).toBe(false);
  });
  it("allows only substantial indexed public articles when operator approval and real slot are present", () => {
    expect(publicReviewArticleAdSlot(good)).toBe("1234567890");
  });
  it("blocks private, nonindexed, unapproved, thin, or unconfigured review surfaces", () => {
    expect(publicReviewArticleAdSlot({ ...good, article: { ...good.article, is_session_article_noindex: true } })).toBeNull();
    expect(publicReviewArticleAdSlot({ ...good, story: { ...good.story, article_status: "live_noindex" } })).toBeNull();
    expect(publicReviewArticleAdSlot({ ...good, article: { ...good.article, body_md: "Short story" } })).toBeNull();
    expect(publicReviewArticleAdSlot({ ...good, config: { ...good.config, google_ad_account_approved: false } })).toBeNull();
    expect(publicReviewArticleAdSlot({ ...good, config: { ...good.config, google_ad_slot_id: "REPLACE_ME" } })).toBeNull();
    expect(publicReviewArticleAdSlot({ ...good, config: { ...good.config, google_ad_slot_id: "0000000000" } })).toBeNull();
  });
  it("requires canonical blog story, never private form-only content", () => {
    expect(publicReviewArticleAdSlot({ ...good, story: { ...good.story, article_url: "https://evil.invalid/blog/x" } })).toBeNull();
    expect(publicReviewArticleAdSlot({ ...good, story: null })).toBeNull();
  });
});
